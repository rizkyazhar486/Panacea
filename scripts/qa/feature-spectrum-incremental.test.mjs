// The spectrum is deterministic and must not repaint the whole document on
// every unrelated DOM change. Execute the actual browser script in a small VM.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'

const source=readFileSync(new URL('../../public/ui-iterations/panacea-feature-spectrum-v48.js',import.meta.url),'utf8')
function fixture(){
 let documentScans=0, callback, observed
 const frames=[], listeners=new Map()
 class Element {
  constructor(tag,attrs={},text=''){
   this.tagName=tag;this.attributes={...attrs};this.dataset={};this.textContent=text;this.children=[];this.parentElement=null;this.isConnected=true
   this.style={writes:0,values:{},setProperty(k,v){this.writes++;this.values[k]=v},removeProperty(k){delete this.values[k]},getPropertyValue(k){return this.values[k]??''},getPropertyPriority(){return ''}}
   this.classList={add(){}}
  }
  append(node){node.parentElement=this;node.isConnected=true;this.children.push(node)}
  getAttribute(k){return this.attributes[k]??null}
  setAttribute(k,v){this.attributes[k]=String(v)}
  removeAttribute(k){delete this.attributes[k]}
  closest(selector){for(let el=this;el;el=el.parentElement)if(el.tagName==='a'&&(selector==='a'||(selector==='a[href]'&&el.getAttribute('href')!==null)))return el;return null}
  querySelectorAll(selector){return this.children.flatMap(n=>[...(n.tagName==='a'&&(n.getAttribute('href')!==null||selector.includes('data-pmd-feature-link')&&n.dataset.pmdFeatureLink==='true')?[n]:[]),...n.querySelectorAll(selector)])}
 }
 class HTMLAnchorElement extends Element {constructor(href,label){super('a',{href,'aria-label':label})}}
 const root=new Element('html'),main=new Element('main'),aside=new Element('aside')
 root.append(main);root.append(aside)
 const anchors=Array.from({length:40},(_,i)=>new HTMLAnchorElement('/clinical?item='+i,'Clinical '+i))
 anchors.forEach(a=>main.append(a))
 const window={location:{origin:'https://panacea.test',pathname:'/',search:''},requestAnimationFrame(f){frames.push(f);return frames.length},addEventListener(k,f){listeners.set(k,f)},dispatchEvent(e){listeners.get(e.type)?.()}}
 const document={documentElement:root,readyState:'complete',querySelectorAll(s){documentScans++;return root.querySelectorAll(s)},querySelector(){return null},addEventListener(){}}
 const history={pushState(){},replaceState(){}}
 const sandbox={window,document,Element,HTMLAnchorElement,URL,history,Event:class{constructor(t){this.type=t}},MutationObserver:class{constructor(f){callback=f}observe(_root,o){observed=o}}}
 vm.runInNewContext(source,sandbox)
 const flush=()=>{while(frames.length){const f=frames.shift();f()}}
 flush()
 return {root,main,aside,anchors,Element,HTMLAnchorElement,history,window,frames,flush,mutate:m=>callback(m),scans:()=>documentScans,options:()=>observed}
}
const added=(target,node)=>({type:'childList',target,addedNodes:[node],removedNodes:[]})
const altered=(target,attributeName)=>({type:'attributes',target,attributeName,addedNodes:[],removedNodes:[]})
test('unrelated subtree changes do not scan or repaint forty unchanged links',()=>{
 const f=fixture(),initial=f.scans(),writes=f.anchors.map(a=>a.style.writes)
 for(let i=0;i<5;i++){const node=new f.Element('p',{},'update '+i);f.aside.append(node);f.mutate([added(f.aside,node)]);f.flush()}
 assert.equal(f.scans(),initial,'no whole-document link scans after unrelated changes')
 assert.deepEqual(f.anchors.map(a=>a.style.writes),writes,'no redundant style writes')
})
test('added subtree and multiple batches paint only the newly added anchor once',()=>{
 const f=fixture(),initial=f.scans(),writes=f.anchors.map(a=>a.style.writes)
 const section=new f.Element('section'),link=new f.HTMLAnchorElement('/sleep','Sleep')
 section.append(link);f.aside.append(section)
 f.mutate([added(f.aside,section)]);f.mutate([added(section,link)])
 assert.equal(f.frames.length,1);f.flush()
 assert.equal(link.dataset.pmdFeaturePalette,'glacial-chrome');assert.equal(link.style.writes,12)
 assert.equal(f.scans(),initial);assert.deepEqual(f.anchors.map(a=>a.style.writes),writes)
})
test('existing link changes repaint the affected anchor for href, label and inner text',()=>{
 const f=fixture(),link=f.anchors[0],other=f.anchors[1],baseline=other.style.writes
 link.setAttribute('href','/training');link.setAttribute('aria-label','Training')
 f.mutate([altered(link,'href'),altered(link,'aria-label')]);f.flush()
 assert.equal(link.dataset.pmdFeaturePalette,'aurora-sky')
 link.setAttribute('aria-label','');link.setAttribute('href','/foo');link.textContent='Sleep'
 f.mutate([{type:'characterData',target:{parentElement:link},addedNodes:[],removedNodes:[]}]);f.flush()
 assert.equal(link.dataset.pmdFeaturePalette,'glacial-chrome')
 assert.equal(other.style.writes,baseline)
})
test('internal link changed to external removes only owned decoration',()=>{
 const f=fixture(),link=f.anchors[0];link.style.setProperty('--independent','keep')
 link.setAttribute('href','https://other.test/path');f.mutate([altered(link,'href')]);f.flush()
 assert.equal(link.dataset.pmdFeatureLink,undefined);assert.equal(link.dataset.pmdFeaturePalette,undefined)
 assert.equal(link.getAttribute('data-pmd-feature-name'),null);assert.equal(link.style.values['--pmd-feature-primary'],undefined)
 assert.equal(link.style.values['--independent'],'keep')
})
test('history navigation still initiates full recoloring, including earlier changed links',()=>{
 const f=fixture(),initial=f.scans();const link=f.anchors[0]
 link.setAttribute('href','/sleep');link.setAttribute('aria-label','Sleep')
 f.history.pushState({},'', '/sleep');f.flush()
 assert.equal(f.scans(),initial+1);assert.equal(link.dataset.pmdFeaturePalette,'glacial-chrome')
})

test('href removal during full route paint clears previously owned decoration',()=>{
 const f=fixture(),link=f.anchors[0];f.history.pushState({},'', '/next')
 link.removeAttribute('href');f.mutate([altered(link,'href')]);f.flush()
 assert.equal(link.dataset.pmdFeatureLink,undefined);assert.equal(link.style.values['--pmd-feature-primary'],undefined)
})
test('nested reinserted anchor with href removed while detached clears stale decoration',()=>{
 const f=fixture(),link=f.anchors[0],wrapper=new f.Element('section');f.main.children.splice(0,1)
 link.parentElement=null;link.isConnected=false;f.mutate([{type:'childList',target:f.main,addedNodes:[],removedNodes:[link]}])
 f.flush();link.removeAttribute('href');wrapper.append(link);f.aside.append(wrapper);f.mutate([added(f.aside,wrapper)]);f.flush()
 assert.equal(link.dataset.pmdFeatureLink,undefined);assert.equal(link.style.values['--pmd-feature-primary'],undefined)
})

test('identical route and link styles are not rewritten, but altered owned values are repaired',()=>{
 const f=fixture(),link=f.anchors[0],rootWrites=f.root.style.writes,linkWrites=link.style.writes
 f.mutate([altered(link,'aria-label')]);f.flush()
 assert.equal(f.root.style.writes,rootWrites,'unchanged route tokens written again')
 assert.equal(link.style.writes,linkWrites,'unchanged link tokens written again')
 const original=link.style.getPropertyValue('--pmd-feature-primary')
 link.style.setProperty('--pmd-feature-primary','#000');f.mutate([altered(link,'aria-label')]);f.flush()
 assert.equal(link.style.getPropertyValue('--pmd-feature-primary'),original)
 f.window.location.pathname='/clinical';f.history.pushState({},'', '/clinical');f.flush()
 assert.equal(f.root.dataset.pmdPalette,'crimson-web');assert.ok(f.root.style.writes>rootWrites)
})
