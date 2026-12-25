// A read-only projection. Edges always join the exact versions in a saved dependency pin.
import {TYPE_FIELDS} from './core.mjs';

const key = record => record.id + '@' + record.version;
const lenses = [
  ['Data','Source bindings',['source']], ['Metric','Definitions',['measure']],
  ['Taxonomy','Dimension rules',['measure']], ['Ontology','Dimensions & members',['dimension','member']],
  ['Interpretation','Guidance & policies',['guidance','policy']], ['Consumption','Preview records',[]],
  ['Shared','Knowledge records',['term','event','document','policy']],
];
const palette = ['#146b73','#7151a3','#9b5b1b','#265a9b','#915069','#417447','#555d6b'];
const kindColor = kind => palette[lenses.findIndex(([, , kinds]) => kinds.includes(kind))] || '#555d6b';

export function buildMap(records) {
  const byKey = new Map(), latest = new Map(), uses = new Map(), usedBy = new Map();
  for (const record of records) {
    byKey.set(key(record),record);
    if ((latest.get(record.id)?.version ?? 0) < record.version) latest.set(record.id,record);
    uses.set(key(record),[]); usedBy.set(key(record),[]);
  }
  for (const record of records) {
    for (const pin of record.dependencies) {
      const target = byKey.get(key(pin));
      if (!target) continue;
      uses.get(key(record)).push(target);
      usedBy.get(key(target)).push(record);
    }
  }
  const current = [...latest.values()].sort((a,b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  function affected(record) {
    const found = new Set([key(record)]), queue = [record], result = [];
    for (let i = 0; i < queue.length; i++) {
      for (const next of usedBy.get(key(queue[i]))) {
        if (found.has(key(next))) continue;
        found.add(key(next)); queue.push(next);
        if (latest.get(next.id) === next) result.push(next);
      }
    }
    return result;
  }
  return {byKey, latest, current, uses, usedBy, affected};
}

function make(tag,text,cls) {
  const el = document.createElement(tag);
  if (text !== undefined) el.textContent = text;
  if (cls) el.className = cls;
  return el;
}
function trigger(label,fn) {
  const button=make('button',label); button.type='button'; button.addEventListener('click',fn); return button;
}
function relationship(from,to) {
  const labels = {source:'Source',required_dimensions:'Required slice',optional_dimensions:'Optional slice',
    guidance:'Guidance',dimension:'Member of',parents:'Parent member',entities:'Entity',applies_to:'Applies to',
    related:'Related record',related_terms:'Related term'};
  for (const [field,label] of Object.entries(labels)) {
    const value = from.spec[field];
    if (value === to.id || (Array.isArray(value) && value.includes(to.id))) return label;
  }
  return 'Pinned dependency';
}
function downloadGraph(svg,filename) {
  const copy=svg.cloneNode(true);
  const blob=new Blob([new XMLSerializer().serializeToString(copy)],{type:'image/svg+xml'});
  const url=URL.createObjectURL(blob),link=make('a');
  link.href=url;link.download=filename;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function svgNode(name,attrs,text) {
  const el=document.createElementNS('http://www.w3.org/2000/svg',name);
  for (const [field,value] of Object.entries(attrs)) el.setAttribute(field,String(value));
  if (text !== undefined) el.textContent=text;
  return el;
}
function graph(record,inputs,outputs,navigate) {
  const max=5, left=inputs.slice(0,max), right=outputs.slice(0,max);
  const height=100+Math.max(left.length,right.length,1)*64, middle=(height+24)/2;
  const svg=svgNode('svg',{viewBox:'0 0 840 '+height,role:'group',
    'aria-label':'Dependencies, selected record and referring records'});
  svg.append(svgNode('rect',{width:840,height,fill:'#f5f8f8'}));
  const label=(x,y,value,size=13,color='#283c48',weight=400)=>svgNode('text',{x,y,'font-family':'Arial, sans-serif',
    'font-size':size,fill:color,'font-weight':weight},value);
  for (const [x,title] of [[16,'Dependencies · '+inputs.length],[310,'Selected version'],[604,'Referring versions · '+outputs.length]]) svg.append(label(x,27,title,14,'#344554',700));
  const pos=(i,total)=>middle+(i-(total-1)/2)*64;
  function connect(x,y,endX,endY) {
    const mid=(x+endX)/2;
    svg.append(svgNode('path',{pathLength:1,d:'M '+x+' '+y+' C '+mid+' '+y+' '+mid+' '+endY+' '+endX+' '+endY,fill:'none',stroke:'#879ea7','stroke-width':2}));
  }
  left.forEach((r,i)=>connect(236,pos(i,left.length),310,middle));
  right.forEach((r,i)=>connect(530,middle,604,pos(i,right.length)));
  function tile(r,x,y,detail,focal=false) {
    const group=svgNode('g',focal?{}:{tabindex:0,role:'button','aria-label':r.name+', version '+r.version+', '+detail});
    group.append(svgNode('title',{},r.name+' · '+key(r)+' · '+detail));
    group.append(svgNode('rect',{x,y:y-22,width:220,height:45,rx:7,fill:focal?'#183a44':'#ffffff',stroke:focal?'#183a44':'#b7c6c9'}));
    group.append(svgNode('circle',{cx:x+12,cy:y-4,r:4,fill:focal?'#91d9ca':kindColor(r.kind)}));
    const title=r.name.length>24?r.name.slice(0,23)+'…':r.name;
    group.append(label(x+23,y,title,13,focal?'#ffffff':'#172e36',700),label(x+12,y+16,detail+' · v'+r.version,11,focal?'#c9e4dd':'#526775'));
    if (!focal) {
      group.addEventListener('click',()=>navigate(r));
      group.addEventListener('keydown',event=>{if(['Enter',' '].includes(event.key)){event.preventDefault();navigate(r);}});
    }
    svg.append(group);
  }
  left.forEach((r,i)=>tile(r,16,pos(i,left.length),relationship(record,r)));
  tile(record,310,middle,record.kind,true);
  right.forEach((r,i)=>tile(r,604,pos(i,right.length),relationship(r,record)));
  if (!inputs.length) svg.append(label(16,middle,'No pinned inputs',13));
  if (!outputs.length) svg.append(label(604,middle,'No referring versions',13));
  return svg;
}

// Show current records and the historical versions they actually reach.
function overview(model,navigate,open,remember) {
  const sections = [
    {name:'Sources',kinds:['source'],x:18,y:0}, {name:'Metrics',kinds:['measure'],x:311,y:0},
    {name:'Interpretation',kinds:['guidance','policy'],x:604,y:0},
    {name:'Ontology',kinds:['dimension','member'],x:18,y:1},
    {name:'Shared knowledge',kinds:['term','event','document'],x:604,y:1},
  ];
  const visible=new Set(model.current);
  for (const r of visible) for (const input of model.uses.get(key(r))) visible.add(input);
  const summary=make('details',undefined,'map-overview');
  summary.open=open;
  summary.addEventListener('toggle',()=>{if(summary.isConnected)remember(summary.open);});
  summary.append(make('summary','Workspace graph · '+visible.size+' record versions'));
  if(visible.size>60) {
    // Keep large graphs legible. Aggregate actual dependency pins by family.
    const families=new Map(),links=new Map();
    for(const group of sections)for(const kind of group.kinds)families.set(kind,group.name);
    for(const r of visible)for(const target of model.uses.get(key(r))){
      const label=families.get(r.kind)+' → '+families.get(target.kind);
      links.set(label,(links.get(label)||0)+1);
    }
    summary.append(make('p','Grouped by record family above 60 versions. Inspect any individual record in its layer.'));
    const names=sections.filter(group=>group.kinds.some(kind=>[...visible].some(r=>r.kind===kind))).map(group=>group.name);
    const table=make('table',undefined,'map-matrix'),head=make('tr');
    table.append(make('caption','Number of pinned links from each row to each column'));
    head.append(make('th','From / to'));
    for(const name of names)head.append(make('th',name));
    const thead=make('thead');thead.append(head);table.append(thead);
    const tbody=make('tbody'),max=Math.max(1,...links.values());
    for(const name of names){
      const tr=make('tr'),rowHead=make('th',name);rowHead.scope='row';tr.append(rowHead);
      for(const target of names){
        const n=links.get(name+' → '+target)||0,cell=make('td',String(n));
        cell.dataset.density=n===0?'empty':n>=max/2?'high':'low';tr.append(cell);
      }
      tbody.append(tr);
    }
    table.append(tbody);const container=make('div',undefined,'map-canvas');container.append(table);summary.append(container);return summary;
  }
  for(const group of sections)group.items=[...visible].filter(r=>group.kinds.includes(r.kind)).sort((a,b)=>a.name.localeCompare(b.name)||a.version-b.version);
  const top=76+Math.max(...sections.filter(g=>!g.y).map(g=>g.items.length))*32;
  const height=top+64+Math.max(...sections.filter(g=>g.y).map(g=>g.items.length))*32;
  const svg=svgNode('svg',{viewBox:'0 0 840 '+height,role:'group','aria-label':'Workspace dependency graph'});
  svg.append(svgNode('rect',{width:840,height,fill:'#f5f8f8'}));
  const positions=new Map();
  for(const g of sections){
    const y=g.y?top:12;
    svg.append(svgNode('text',{x:g.x,y:y+18,fill:'#405c64','font-family':'Arial, sans-serif','font-weight':700,'font-size':13},g.name+' · '+g.items.length));
    g.items.forEach((r,i)=>positions.set(r,{x:g.x,y:y+42+i*32}));
  }
  for(const [r,a] of positions)for(const dep of model.uses.get(key(r))){
    const b=positions.get(dep);
    const dir=b.x>=a.x?1:-1;
    const start=a.x+(dir===1?202:0), end=b.x+(dir===1?0:202);
    const bend=dir*35;
    svg.append(svgNode('path',{pathLength:1,d:'M '+start+' '+a.y+' C '+(start+bend)+' '+a.y+' '+(end-bend)+' '+b.y+' '+end+' '+b.y,fill:'none',stroke:'#a9b9bd','stroke-width':1.5}));
  }
  for(const [r,{x,y}] of positions){
    const g=svgNode('g',{tabindex:0,role:'button','aria-label':'Explore '+r.name+' version '+r.version});
    g.append(svgNode('title',{},r.name+' · '+key(r)),svgNode('rect',{x,y:y-12,width:202,height:25,rx:5,fill:'#fff',stroke:'#c3d0d1'}),
      svgNode('circle',{cx:x+10,cy:y,r:4,fill:kindColor(r.kind)}),
      svgNode('text',{x:x+20,y:y+4,fill:'#243e47','font-family':'Arial, sans-serif','font-size':12},
        (r.name.length>23?r.name.slice(0,22)+'…':r.name)+' · v'+r.version));
    g.addEventListener('click',()=>navigate(r));
    g.addEventListener('keydown',e=>{if([' ','Enter'].includes(e.key)){e.preventDefault();navigate(r);}});
    svg.append(g);
  }
  const canvas=make('div',undefined,'map-canvas');
  canvas.append(svg);summary.append(make('p','Each line is a stored dependency. Select a record to inspect its links and reporting rules.'),canvas,trigger('Download workspace graph (SVG)',()=>downloadGraph(svg,'workspace-relationships.svg')));return summary;
}

export function contextMap(host,{inspect,compose,openExample}) {
  const tabs=host.querySelector('.map-lenses'), area=host.querySelector('.map-content'), summary=host.querySelector('.map-summary');
  let previous=null,model=null,active='Metric',chosen=null,filter='',mode=null;
  let overviewOpen=true;
  function render(state,payload) {
    if (previous!==state) {
      model=buildMap(state.records);previous=state;
      if(mode!==state.mode){active='Metric';chosen=null;filter='';mode=state.mode;overviewOpen=true;}
    }
    const preview=payload?.records.map(e=>model.byKey.get(key(e.record))).filter(Boolean) || [];
    const rules=record=>record.spec.required_dimensions.length+record.spec.optional_dimensions.length;
    const rowsFor=([name,,kinds])=>name==='Consumption'?preview:model.current.filter(r=>kinds.includes(r.kind)&&(name!=='Taxonomy'||rules(r)>0));
    const count=(lens,rows)=>lens[0]==='Taxonomy'?rows.reduce((s,r)=>s+rules(r),0):rows.length;
    const redraw=()=>render(state,payload);
    function visit(record) {
      active=lenses.find(l=>l[2].includes(record.kind))[0];chosen=key(record);filter='';overviewOpen=false;redraw();
      area.querySelector('.map-record-title')?.focus();
    }
    const linkCount=[...model.uses.values()].reduce((sum,rows)=>sum+rows.length,0);
    summary.replaceChildren();
    for (const [label,value] of [['current records',model.current.length],['stored versions',state.records.length],['version-pinned links',linkCount]]) {
      const item=make('span');
      item.append(make('b',String(value)),document.createTextNode(' '+label));
      summary.append(item);
    }
    tabs.replaceChildren();
    for(const [i,lens] of lenses.entries()) {
      const button=trigger('',()=>{active=lens[0];chosen=null;filter='';overviewOpen=false;redraw();tabs.querySelector('[aria-pressed="true"]').focus();});
      button.setAttribute('aria-pressed',String(active===lens[0]));
      button.append(make('span',lens[0]),make('strong',String(count(lens,rowsFor(lens)))),make('small',lens[1]));
      button.style.setProperty('--map-accent',palette[i]);tabs.append(button);
    }
    area.replaceChildren();
    if(!state.records.length) {
      area.append(make('h3','Your workspace is empty'),make('p','Add or import a record to see it here. The Oregon example opens in a separate workspace.'),trigger('Explore the Oregon example',openExample));return;
    }
    const lens=lenses.find(l=>l[0]===active),rows=rowsFor(lens);
    area.append(overview(model,visit,overviewOpen,value=>{overviewOpen=value;}));
    if(active==='Data') area.append(make('p','Counts registered source bindings. Inspect the binding, row grain and column mappings for each source.'));
    if(active==='Consumption') {
      area.append(make('p',preview.length?'Exact versions in the current browser preview. Execution requires separate authorization.':'Compose a point of view to see the exact records included in its local preview.'),trigger('Compose a point of view',compose));
    }
    if(!rows.length){if(active!=='Consumption')area.append(make('p','No '+lens[1].toLowerCase()+' in this workspace.'));return;}
    const controls=make('div',undefined,'map-controls');
    const searchLabel=make('label','Filter this layer'),search=make('input');search.type='search';search.value=filter;searchLabel.append(search);
    const choiceLabel=make('label',active==='Taxonomy'?'Metric with slice rules':'Record'),choice=make('select');choiceLabel.append(choice);
    controls.append(searchLabel,choiceLabel);area.append(controls);
    const pane=make('div');area.append(pane);
    function fill() {
      const term=filter.toLowerCase().trim();
      const candidates=rows.filter(r=>(r.name+' '+r.id).toLowerCase().includes(term));
      let selected=model.byKey.get(chosen);
      if(selected&&!candidates.some(r=>r.id===selected.id))selected=null;
      if(!selected)selected=candidates[0];
      choice.replaceChildren();
      const options=candidates.slice();
      if(selected&&!options.includes(selected))options.unshift(selected);
      for(const r of options){const opt=make('option',r.name+' · '+key(r));opt.value=key(r);choice.append(opt);}
      choice.disabled=!selected;pane.replaceChildren();if(!selected){pane.append(make('p','No matching records.'));return;}
      chosen=key(selected);choice.value=chosen;
      const title=make('h3',selected.name,'map-record-title');title.tabIndex=-1;
      const history=state.records.filter(r=>r.id===selected.id).sort((a,b)=>b.version-a.version);
      if(history.length>1 && active!=='Consumption'){
        const versionLabel=make('label','Stored version'),versions=make('select');
        for(const r of history){const opt=make('option','Version '+r.version);opt.value=key(r);versions.append(opt);}
        versions.value=key(selected);versions.addEventListener('change',()=>{chosen=versions.value;fill();});
        versionLabel.append(versions);pane.append(versionLabel);
      }
      pane.append(title,make('p',selected.id+' · v'+selected.version+' · '+selected.owner+' · '+selected.kind,'map-meta'));
      if(selected.description) pane.append(make('p',selected.description));
      if(active==='Taxonomy'){
        const dims=make('div',undefined,'map-pills');
        for(const [ids,label] of [[selected.spec.required_dimensions,'Required'],[selected.spec.optional_dimensions,'Optional']]) for(const id of ids){
          const target=model.uses.get(chosen).find(r=>r.id===id);
          if(target)dims.append(trigger(label+' · '+target.name,()=>visit(target)));
        }
        pane.append(dims);
      }
      const details=make('dl',undefined,'map-fields');
      for(const descriptor of TYPE_FIELDS[selected.kind]){
        const val=selected.spec[descriptor.key];
        const value=Array.isArray(val)?val.join(' · '):val&&typeof val==='object'?Object.entries(val).map(([k,v])=>k+' → '+v).join(' · '):String(val);
        if(value){const group=make('div');group.append(make('dt',descriptor.label),make('dd',value));details.append(group);}
      }
      pane.append(details);
      const inputs=model.uses.get(chosen),outputs=model.usedBy.get(chosen),affected=model.affected(selected);
      pane.append(make('h4','Record relationships'));
      const diagram=graph(selected,inputs,outputs,visit),scroll=make('div',undefined,'map-canvas');scroll.append(diagram);pane.append(scroll);
      if(inputs.length>5||outputs.length>5)pane.append(make('p','Showing up to five links on each side. All connections are listed below.'));
      const connections=make('details'),list=make('ul');connections.append(make('summary','All direct connections ('+(inputs.length+outputs.length)+')'));
      for(const [items,prefix] of [[inputs,'Uses'],[outputs,'Used by']]) for(const r of items){const li=make('li');li.append(trigger(prefix+' · '+r.name+' · '+key(r),()=>visit(r)));list.append(li);}
      connections.append(list);
      const impact=make('details');impact.append(make('summary','Downstream impact · '+affected.length+' current records'));
      impact.append(make('p','Current records that depend directly or indirectly on this exact version. A new version requires explicit repinning.'));
      const impactList=make('ul');for(const r of affected){const li=make('li');li.append(trigger(r.name+' · '+key(r),()=>visit(r)));impactList.append(li);}impact.append(impactList);
      const actions=make('div',undefined,'map-actions');
      actions.append(trigger('Inspect full record',()=>inspect(selected)),trigger('Download record graph (SVG)',()=>downloadGraph(diagram,selected.id+'-v'+selected.version+'-relationships.svg')));
      pane.append(connections,impact,actions);
    }
    search.addEventListener('input',()=>{filter=search.value;fill();});
    choice.addEventListener('change',()=>{chosen=choice.value;fill();});fill();
  }
  return render;
}
