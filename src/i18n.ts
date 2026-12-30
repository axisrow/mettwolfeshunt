import {fauna,type PreyKind} from './fauna.ts'

// Source-language text is the key. Its translations are in i18n.json, which
// the build ships as window.i18n before this module runs.
type Catalog=Record<string,[string,string]>
const languages=['ru','en','zh-Hans'] as const
export type Language=typeof languages[number]
let current:Language='ru'
function catalog():Catalog{return (globalThis as {i18n?:Catalog}).i18n??{}}

/** Only a known code counts. Anything else, including no stored choice, keeps the source language. */
export function readLanguage(value:unknown):Language{
  return languages.includes(value as Language)?value as Language:'ru'
}
/** Choose the language of t() without touching the page. */
export function use(lang:Language){current=lang}

/** Translate source text, filling {name} placeholders. A string that is missing
 * or empty in the selected language falls back to English, then to the source,
 * never to a key or to nothing. */
export function t(text:string,args?:Record<string,unknown>):string{
  const all=catalog(),entry=Object.hasOwn(all,text)?all[text]:undefined
  const out=current==='ru'||!entry?text:entry[current==='en'?0:1]||entry[0]||text
  return args?out.replace(/\{(\w+)\}/g,(match,name)=>String(args[name]??match)):out
}
export const prey=(kind:PreyKind)=>t(fauna[kind].name)
/** The prey as the object of a sentence: accusative in Russian, a lowercase name with an article in English. */
export const preyObject=(kind:PreyKind)=>current==='ru'?fauna[kind].acc:current==='en'?'the '+prey(kind).toLowerCase():prey(kind)

const sources=new Map<Node,string>()
// Code may replace the text of a node after it was translated. Keep the source
// so that a later switch translates the original instead of a translation.
// A sole text child is tracked by its element, which outlives such replacements.
// Attributes are always tracked by themselves: an attribute has no parent node,
// and the tooltip and the label of one element may differ (the pause button).
const slot=(node:Node)=>node.nodeType===Node.TEXT_NODE&&node.parentNode?.childNodes.length===1?node.parentNode:node
/** Swap the static text and tooltips of these nodes to the current language. */
export function translate(...roots:(Element|DocumentFragment)[]){
  const swap=(node:Node,read:()=>string,write:(text:string)=>void)=>{
    const id=slot(node),source=sources.get(id)??read()
    // Text that code fills in later and names that are not translated are left alone.
    if(!sources.has(id)&&current!=='ru'&&!Object.hasOwn(catalog(),source.trim()))return
    sources.set(id,source)
    const text=source.replace(source.trim(),t(source.trim()))
    if(text!==read())write(text)
  }
  for(const root of roots){
    const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT)
    for(let node=walker.nextNode() as Text|null;node;node=walker.nextNode() as Text|null)
      swap(node,()=>node.data,text=>node.data=text)
    const titled=[...(root instanceof Element?[root]:[]),...root.querySelectorAll('[title],[aria-label]')]
    for(const el of titled)for(const name of ['title','aria-label']){
      const attribute=el.getAttributeNode(name)
      if(attribute)swap(attribute,()=>attribute.value,text=>attribute.value=text)
    }
  }
}
/** Switch the whole interface and remember the choice for t(). */
export function setLanguage(lang:Language){
  use(lang)
  document.documentElement.lang=lang
  translate(...Array.from(document.querySelectorAll('#world,#cover,#hud,#toolbar,#shade')))
}
