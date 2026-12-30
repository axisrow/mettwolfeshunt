/** Every player-visible string has both translations, and a missing one never
 * reaches the screen as a key or in the wrong language. */
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {fauna,preyKinds,lonePrey} from '../src/fauna.ts'
import {t,use,readLanguage,prey,preyObject} from '../src/i18n.ts'

const source=name=>readFileSync(new URL('../src/'+name,import.meta.url),'utf8')
const table=JSON.parse(source('i18n.json'))
globalThis.i18n=table
// The four animals of the ordinary valley and the opossum of its separate hunt.
const animals=[...preyKinds,lonePrey]
const cyrillic=/[\u0400-\u04FF]/
// Key caps, codes and the channel's name are the same in every language.
const untranslatable=new Set(['←','→','↑','↓','0','1','2','3','4','03:00','E','Esc','F','Shift','Tab','Tab / 1–4',
  "Matt Wolfe's","Matt Wolfe's AI Animal Channel",'AI Animal Channel','RU','EN','中文'])

/** Source text of the interface: markup, tooltips and every source-language literal of the menu and hunt code. */
function used(){
  const strings=new Map()
  for(const file of ['menu.html','touch.html']){
    // Without scripts nothing can translate, so that one line names all three languages itself.
    const html=source(file).replace(/<noscript>.*<\/noscript>/s,'')
    for(const [,text] of html.matchAll(/>([^<>]+)</g))if(text.trim())strings.set(text.trim(),file)
    for(const [,text] of html.matchAll(/\b(?:title|aria-label)="([^"]*)"/g))strings.set(text,file)
  }
  // Russian text may only be written as a whole string. Joining fragments
  // breaks word order and grammar in other languages.
  for(const file of ['main.ts','hunt.ts']){
    const code=source(file)
    for(const [,text] of code.matchAll(/'([^'\n]*)'/g))if(cyrillic.test(text))strings.set(text,file)
    for(const [,text] of code.matchAll(/\bt\('([^'\n]*)'/g))strings.set(text,file)
  }
  return strings
}

test('every interface string has an English and a Chinese translation',()=>{
  const strings=used()
  // Guard the scan itself: a pattern that matches nothing would pass for the wrong reason.
  for(const [text,file] of [['Начать охоту','menu.html'],['Сложность','menu.html'],
    ['Опоссум','menu.html'],['отдельная охота','menu.html'],
    ['Движение. Вверх для бега, в стороны для поворота, вниз для торможения и разворота','touch.html'],
    ['До прыжка {n}','main.ts'],['Цель выбрана · {prey}','hunt.ts']])assert.equal(strings.get(text),file,text)
  assert.ok(strings.size>150,'the scan found only '+strings.size+' strings')
  const missing=[]
  for(const [text,where] of strings){
    if(untranslatable.has(text))continue
    const entry=table[text]
    if(!Array.isArray(entry)||entry.length!==2||entry.some(part=>typeof part!=='string'||!part.trim()))missing.push(where+': '+text)
    else for(const part of entry)assert.ok(!cyrillic.test(part),text+' keeps Russian in a translation: '+part)
  }
  assert.deepEqual(missing,[])
  // A string without Cyrillic in its source is found by its call, not by its letters.
  assert.ok(table[' %']&&table['{label}. Сменить цель'])
  for(const kind of animals){
    const name=table[fauna[kind].name]
    assert.ok(name?.every(part=>typeof part==='string'&&part.trim()),'no translated name for '+kind)
  }
})

test('no translation is orphaned and placeholders survive every language',()=>{
  const strings=used()
  assert.deepEqual(Object.keys(table).filter(text=>!strings.has(text)&&!animals.some(kind=>fauna[kind].name===text)),[])
  const names=text=>(text.match(/\{(\w+)\}/g)??[]).sort().join()
  for(const [text,[english,chinese]] of Object.entries(table))
    assert.deepEqual([names(english),names(chinese)],[names(text),names(text)],text)
})

test('the interface text is unique in the dictionary file',()=>{
  const keys=[...source('i18n.json').matchAll(/^  "(.+)": \[/gm)].map(m=>m[1])
  assert.equal(new Set(keys).size,keys.length)
  assert.equal(keys.length,Object.keys(table).length)
})

test('a missing string falls back to English, then to the source language, never to a key',()=>{
  globalThis.i18n={'Только по-английски':['Only in English'],'Число {n}':['Number {n}','数字 {n}']}
  use('zh-Hans')
  assert.equal(t('Только по-английски'),'Only in English')
  assert.equal(t('Число {n}',{n:3}),'数字 3')
  use('en')
  assert.equal(t('Только по-английски'),'Only in English')
  assert.equal(t('Число {n}',{n:3}),'Number 3')
  assert.equal(t('Число {n}',{other:3}),'Number {n}')
  // An empty translation counts as missing as well, whatever language it belongs to.
  globalThis.i18n={'Только по-английски':['Only in English','']}
  use('zh-Hans')
  assert.equal(t('Только по-английски'),'Only in English')
  globalThis.i18n={'Пусто':['','数字'],'Совсем пусто':['',''],'Число {n}':['','']}
  use('en')
  assert.equal(t('Пусто'),'Пусто','an empty English translation falls back to the source')
  assert.equal(t('Совсем пусто'),'Совсем пусто')
  assert.equal(t('Число {n}',{n:3}),'Число 3')
  use('zh-Hans')
  assert.equal(t('Пусто'),'数字')
  assert.equal(t('Совсем пусто'),'Совсем пусто')
  for(const lang of ['en','zh-Hans']){
    use(lang)
    assert.equal(t('Нет в словаре'),'Нет в словаре')
  }
  globalThis.i18n=undefined
  assert.equal(t('Только по-английски'),'Только по-английски')
})

test('an unknown or absent stored language keeps the source language',()=>{
  assert.equal(readLanguage(undefined),'ru')
  assert.equal(readLanguage('fr'),'ru')
  assert.equal(readLanguage('en-US'),'ru')
  assert.equal(readLanguage('zh'),'ru')
  assert.equal(readLanguage(''),'ru')
  for(const lang of ['ru','en','zh-Hans'])assert.equal(readLanguage(lang),lang)
})

test('prey names follow the grammar of the chosen language',()=>{
  globalThis.i18n=table
  use('ru')
  assert.deepEqual([prey('roe'),preyObject('roe')],['Косуля','косулю'])
  assert.deepEqual([prey('opossum'),preyObject('opossum')],['Опоссум','опоссума'])
  use('en')
  assert.deepEqual([prey('roe'),preyObject('roe'),t('Найдите {prey}',{prey:preyObject('hare')})],['Roe deer','the roe deer','Find the mountain hare'])
  assert.deepEqual([prey('opossum'),preyObject('opossum')],['Opossum','the opossum'])
  use('zh-Hans')
  assert.equal(t('Догоните {prey}',{prey:preyObject('fox')}),'追上狐狸')
  assert.equal(t('Найдите {prey}',{prey:preyObject('opossum')}),'寻找负鼠')
})
