"""Read-only projection of the pinned Oregon revenue records for the public pilot."""
import json
from urllib.parse import parse_qsl, urlencode

from .domain_agents import RELEASE

METRIC = "context:finance.sector_revenue"
SOURCE = "context:finance.sector_revenue_source"
GUIDANCE = "context:finance.revenue_guidance"
SECTORS = ("Residential", "Commercial", "Industrial", "Transportation")
TOOL = "prefrontal_extract_detail"
SCHEMA = {"type":"object", "additionalProperties":False, "required":["object_id","version","pov"],
          "properties":{"object_id":{"const":METRIC}, "version":{"type":"integer","const":1},
                        "pov":{"type":"string","maxLength":256}}}


def selector(sector=None, rows="sector"):
    fields = {"state":"OR", "year":"2024", "rows":rows, "aggregation":"none"}
    if sector is not None:
        fields["sector"] = sector
    return urlencode(fields)


def parse(arguments):
    if (set(arguments) != {"object_id","version","pov"} or arguments["object_id"] != METRIC
            or type(arguments["version"]) is not int or arguments["version"] != 1
            or not isinstance(arguments["pov"], str) or len(arguments["pov"]) > 256):
        raise ValueError("Invalid detail request")
    pairs = parse_qsl(arguments["pov"], keep_blank_values=True, strict_parsing=True, max_num_fields=5)
    fields = dict(pairs)
    required = {"state","year","rows","aggregation"}
    if (len(pairs) != len(fields) or set(fields) not in (required, required | {"sector"})
            or fields["state"] != "OR" or fields["year"] != "2024" or fields["aggregation"] != "none"
            or fields["rows"] not in ("sector","county")
            or ("sector" in fields and fields["sector"] not in SECTORS)):
        raise ValueError("Unsupported selector")
    return fields


def project(bundle, fields):
    """Called only after live registry checks cover the metric and the full dependency set."""
    entries = {e["record"]["id"]:e for e in bundle["records"]}
    records = {key:e["record"] for key,e in entries.items()}
    if (bundle["release"] != RELEASE or bundle["workspace"] != "finance"
            or set(records) != {METRIC,SOURCE,GUIDANCE}
            or [records[k]["layer"] for k in (METRIC,SOURCE,GUIDANCE)] != ["metric","data","interpretation"]
            or any(record["version"] != 1 for record in records.values())
            or {p["id"] for p in records[METRIC]["dependencies"]} != {SOURCE,GUIDANCE}):
        raise ValueError("Unexpected release or dependency")
    source = json.loads(records[SOURCE]["content"]["text"])
    data = source["data"]
    rows = data["rows"]
    if (data["state"] != fields["state"] or str(data["year"]) != fields["year"]
            or data["units"] != "thousand USD" or data["grain"] != ["state","year","sector"]
            or len(rows) != len(SECTORS) or {row["sector"] for row in rows} != set(SECTORS)
            or any(type(row["revenue"]) is not int or row["revenue"] < 0 for row in rows)
            or sum(row["revenue"] for row in rows) != data["published_total"]):
        raise ValueError("Invalid published detail")
    county = fields["rows"] == "county"
    evidence = [{"id":key, "version":1, "layer":records[key]["layer"],
                 "record_hash":entries[key]["content_hash"], "evidence":records[key]["evidence"]}
                for key in (METRIC,SOURCE,GUIDANCE)]
    return {"contract":"prefrontal.detail.v1", "status":"unsupported_dimension" if county else "returned",
            "object":{"id":METRIC, "version":1, "domain":"finance", "layer":"metric",
                      "name":records[METRIC]["claim"], "address":"finance/metric/retail-electricity-revenue"},
            "pov":selector(fields.get("sector"),fields["rows"]), "filters":{
                k:v for k,v in fields.items() if k in {"state","year","sector"}},
            "row_dimension":fields["rows"], "aggregation":"none", "units":data["units"], "grain":data["grain"],
            "rows":[] if county else [dict(sector=r["sector"], revenue=r["revenue"]) for r in rows
                                      if "sector" not in fields or r["sector"] == fields["sector"]],
            "reason":records[GUIDANCE]["content"]["limits"][0] if county else None,
            "caveats":[limit for key in (METRIC,SOURCE,GUIDANCE) for limit in records[key]["content"]["limits"]],
            "publication":source["source"], "pins":evidence, "release":bundle["release"],
            "manifest_hash":bundle["manifest_hash"], "valid_until":bundle["valid_until"],
            "review":"simulated public demo", "execution_authorized":False}
