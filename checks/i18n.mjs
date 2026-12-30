/** Play the real interface in Russian, English and Simplified Chinese. Pick the
 * language with the toolbar control, read every screen, win and lose a hunt
 * with the same input in each language, then reload. Then load the web build
 * with its translation file: decoded correctly, delivered in slow pieces,
 * missing, and beside a failed download. CHROMIUM=<path> selects the browser.
 * Frames go to work/i18n. */
import assert from 'node:assert/strict'
import {existsSync,readFileSync,mkdirSync,statSync} from 'node:fs'
import {createServer} from 'node:http'
import {once} from 'node:events'
import {chromium} from '@playwright/test'
import {serve} from '../tools/preview.mjs'
import {Forest} from '../src/terrain.ts'
import {Hunt,neutral} from '../src/hunt.ts'
import {delta,bearing} from '../src/math.ts'

// Independent of the dictionary: this is what a player is meant to read.
const brand="Matt Wolfe's AI Animal Channel"
const words={
  ru:{
    start:'Начать охоту',any:'Любая цель',easy:'Лёгкий',hard:'Сложный',
    note:'Держите ↑ для погони. Пробел по сигналу.',hardNote:'Скорость +24% · без подсказок к прыжку',
    place:'Северная тайга',kicker:'Зимняя охота',tagline:'Выследите и поймайте добычу за три минуты.',
    settings:'Настройки',mute:'Отключить звук',fullscreen:'На весь экран',exitFull:'Выйти из полноэкранного режима',language:'Язык',pauseKey:'Пауза (Esc)',
    files:'Загрузка файлов игры',jump:/Пробел\s*Прыжок/,
    guide:'Выберите цель',close:'Закрыть',hare:'Заяц-беляк',roe:'Косуля',boar:'Кабан',fox:'Лисица',
    hareText:'Петляет между деревьями. Срезайте повороты.',graphics:'Графика',auto:'Авто',controls:'Управление',
    run:'Бег, поворот, торможение',sniff:'Принюхаться',sources:'Источники анимаций',done:'Готово',
    mode:'Лёгкий режим',stamina:'Выносливость',scent:'Чутьё',scentOn:'Взят след',slow:'Замедление',cue:'Прыгайте!',space:'Пробел',
    hold:'Удерживайте ↑',keep:'Держите ↑',tree:'Обойдите ель',command:/^До прыжка \d+(,\d)? м$/,metres:/ м$/,
    pause:'Пауза',pauseNote:'Лёгкий режим · Заяц-беляк',resume:'Продолжить',restart:'Начать заново',menu:'Главное меню',again:'Ещё раз',
    change:'. Сменить цель',timeout:'Время вышло',lost:'Добыча ушла. Попробуйте срезать путь на повороте.',missed:/Промах/,
    caught:'Добыча поймана',win:/^Заяц-беляк · \d\d:\d\d · Прыжков — \d+$/,levels:['Высокая','Средняя','Низкая'],
    opossum:'Опоссум',separate:'отдельная охота',hardMode:'Сложный режим',
    previous:'Предыдущие цели',following:'Следующие цели',
    prey:{hare:'зайца',roe:'косулю',boar:'кабана',fox:'лисицу',opossum:'опоссума'},
    stickNote:'Стик вверх. Прыжок по сигналу.',stickCanvas:'Зимняя тайга. Управляйте волком стиком слева.',
    left:'Слева движение',right:'Справа прыжок и чутьё',
    touchHelp:'Для погони сдвиньте левый стик вверх и удерживайте. В лёгком режиме волк сам обходит деревья и ускоряется. Когда кнопка «Прыжок» станет золотой, нажмите её.',
    turnSmooth:'Плавно повернуть',padJump:'Прыжок',padSprint:'Спринт',stickUp:'Стик вверх',
    stickLabel:'Движение. Вверх для бега, в стороны для поворота, вниз для торможения и разворота',
    chosen:'Цель выбрана · Заяц-беляк',scentHint:'Нажмите «Чутьё», чтобы взять след'
  },
  en:{
    start:'Start the hunt',any:'Any target',easy:'Easy',hard:'Hard',
    note:'Hold ↑ to give chase. Press Space on cue.',hardNote:'Speed +24% · no jump cues',
    place:'Northern taiga',kicker:'Winter hunt',tagline:'Track down and catch your prey within three minutes.',
    settings:'Settings',mute:'Mute',fullscreen:'Full screen',exitFull:'Exit full screen',language:'Language',pauseKey:'Pause (Esc)',
    files:'Downloading game files',jump:/Space\s*Jump/,
    guide:'Choose a target',close:'Close',hare:'Mountain hare',roe:'Roe deer',boar:'Wild boar',fox:'Fox',
    hareText:'Weaves between trees. Cut the corners.',graphics:'Graphics',auto:'Auto',controls:'Controls',
    run:'Run, turn, brake',sniff:'Sniff',sources:'Animation sources',done:'Done',
    mode:'Easy mode',stamina:'Stamina',scent:'Scent',scentOn:'Trail found',slow:'Slow motion',cue:'Jump!',space:'Space',
    hold:'Hold ↑',keep:'Keep ↑ held',tree:'Go around the spruce',command:/^Jump in [\d.]+ m$/,metres:/ m$/,
    pause:'Pause',pauseNote:'Easy mode · Mountain hare',resume:'Resume',restart:'Start over',menu:'Main menu',again:'Play again',
    change:'. Change target',timeout:'Time is up',lost:'The prey got away. Try cutting the corner.',missed:/Missed/,
    caught:'Prey caught',win:/^Mountain hare · \d\d:\d\d · Jumps — \d+$/,levels:['High','Medium','Low'],
    opossum:'Opossum',separate:'separate hunt',hardMode:'Hard mode',
    previous:'Previous targets',following:'Next targets',
    prey:{hare:'the mountain hare',roe:'the roe deer',boar:'the wild boar',fox:'the fox',opossum:'the opossum'},
    stickNote:'Stick up. Jump on cue.',stickCanvas:'Winter taiga. Steer the wolf with the stick on the left.',
    left:'Left: move',right:'Right: jump and scent',
    touchHelp:'To give chase, push the left stick up and hold it. In Easy mode the wolf avoids trees and speeds up on its own. When the Jump button turns gold, tap it.',
    turnSmooth:'Turn smoothly',padJump:'Jump',padSprint:'Sprint',stickUp:'Stick up',
    stickLabel:'Movement. Up to run, sideways to turn, down to brake and turn around',
    chosen:'Target chosen · Mountain hare',scentHint:'Tap Scent to pick up the trail'
  },
  'zh-Hans':{
    start:'开始狩猎',any:'任意目标',easy:'简单',hard:'困难',
    note:'按住 ↑ 追逐。看到提示按空格。',hardNote:'速度 +24% · 没有跳跃提示',
    place:'北方泰加林',kicker:'冬季狩猎',tagline:'在三分钟内追踪并捕获猎物。',
    settings:'设置',mute:'关闭声音',fullscreen:'全屏',exitFull:'退出全屏',language:'语言',pauseKey:'暂停 (Esc)',
    files:'正在下载游戏文件',jump:/空格\s*跳跃/,
    guide:'选择目标',close:'关闭',hare:'雪兔',roe:'狍子',boar:'野猪',fox:'狐狸',
    hareText:'在树木间曲折穿行。抄近路截住它。',graphics:'画质',auto:'自动',controls:'操作',
    run:'奔跑、转向、制动',sniff:'嗅探',sources:'动画来源',done:'完成',
    mode:'简单模式',stamina:'体力',scent:'嗅觉',scentOn:'已嗅到足迹',slow:'慢动作',cue:'跳！',space:'空格',
    hold:'按住 ↑',keep:'继续按住 ↑',tree:'绕过云杉',command:/^距跳跃 [\d.]+ 米$/,metres:/ 米$/,
    pause:'暂停',pauseNote:'简单模式 · 雪兔',resume:'继续',restart:'重新开始',menu:'主菜单',again:'再来一次',
    change:'。切换目标',timeout:'时间到',lost:'猎物跑掉了。试试在转弯处抄近路。',missed:/未命中/,
    caught:'捕获猎物',win:/^雪兔 · \d\d:\d\d · 跳跃 \d+ 次$/,levels:['高','中','低'],
    opossum:'负鼠',separate:'单独狩猎',hardMode:'困难模式',
    previous:'之前的目标',following:'之后的目标',
    prey:{hare:'雪兔',roe:'狍子',boar:'野猪',fox:'狐狸',opossum:'负鼠'},
    stickNote:'摇杆向上。看到提示就跳跃。',stickCanvas:'冬季泰加林。用左侧摇杆操控狼。',
    left:'左侧移动',right:'右侧跳跃和嗅觉',
    touchHelp:'追逐时把左侧摇杆向上推并保持。简单模式下狼会自己绕开树木并加速。当「跳跃」按钮变成金色时，点按它。',
    turnSmooth:'平稳转向',padJump:'跳跃',padSprint:'冲刺',stickUp:'摇杆向上',
    stickLabel:'移动。向上奔跑，向两侧转向，向下制动和掉头',
    chosen:'已选目标 · 雪兔',scentHint:'点按「嗅觉」嗅探足迹'
  },
  broken:{en:['Download interrupted','Some files could not be downloaded. Check your connection and try again.','Retry'],
    'zh-Hans':['下载中断','部分文件无法下载。请检查网络连接后重试。','重试']}
}
const languages=Object.keys(words).filter(lang=>lang!=='broken')

const browser=await chromium.launch({
  executablePath:process.env.CHROMIUM || (existsSync('/usr/bin/chromium')?'/usr/bin/chromium':undefined),
  args:['--enable-unsafe-swiftshader']
})
const out='work/i18n'
mkdirSync(out,{recursive:true})
const url='http://localhost:3000/'
const errors=[]
const watch=p=>{
  p.setDefaultTimeout(180000)
  p.on('pageerror',err=>errors.push(String(err)))
  p.on('console',m=>{if(m.type()==='error'&&!m.text().includes('Failed to load resource'))errors.push(m.text().slice(-800))})
}
// Manual animation clock: a software renderer can play a three-minute hunt.
const clock=p=>p.addInitScript(()=>{
  let now=1000,queue=[]
  performance.now=()=>now
  window.requestAnimationFrame=fn=>queue.push(fn)
  window.frameTest=ms=>{now+=ms;const pending=queue;queue=[];for(const draw of pending)draw(now)}
  window.waitingForDraw=()=>queue.length>1
})
// Record the interface at the instant the build reveals it.
const reveal=p=>p.addInitScript(()=>{
  new MutationObserver(()=>{
    if(document.documentElement?.classList.contains('pending')||window.shown)return
    const cover=document.querySelector('#cover')
    window.shown={lang:document.documentElement.lang,start:document.querySelector('#start')?.textContent,
      visible:cover&&getComputedStyle(cover).visibility}
  }).observe(document,{subtree:true,attributes:true,attributeFilter:['class']})
})
// Text and tooltips shown in another language. Hidden panels are filled in again
// before they appear, and the picker lists every language by design.
const leftovers=p=>p.evaluate(()=>{
  const foreign=document.documentElement.lang==='ru'?/\p{Script=Han}/u:/\p{Script=Cyrillic}/u
  const bad=new Set()
  for(const root of document.querySelectorAll('#world,#cover,#toolbar,#hud,#shade'))
    for(const el of [root,...root.querySelectorAll('*')]){
      if(el.closest('#language')||!el.checkVisibility())continue
      for(const node of el.childNodes)if(node.nodeType===3&&foreign.test(node.data))bad.add(node.data.trim().slice(0,70))
      for(const name of ['title','aria-label']){
        const value=el.getAttribute(name)
        if(value&&foreign.test(value))bad.add('@'+value.slice(0,70))
      }
    }
  return [...bad]
})
// Ink of a real glyph next to the ink of characters that no font supplies.
const glyphs=p=>p.evaluate(()=>{
  const ink=text=>{
    const c=document.createElement('canvas');c.width=c.height=44
    const x=c.getContext('2d');x.font='800 34px Text,Arial,sans-serif';x.textBaseline='top';x.fillText(text,3,4)
    const data=x.getImageData(0,0,44,44).data
    let count=0
    for(let i=3;i<data.length;i+=4)if(data[i]>64)count++
    return count
  }
  return {han:ink('中'),cyrillic:ink('Ж'),none:[ink('\u0378'),ink('\uE000'),ink('\uDBFD')]}
})

try{
  const offline=readFileSync('dist/index.html','utf8')
  // Simulate a player who pins the hare with key 1 and looks at the target every
  // `period` milliseconds. This separate simulation only decides keyboard input,
  // so each language receives exactly the same keys.
  function pursuit(seed,period){
    const h=new Hunt(new Forest(),seed,'easy'),events=[]
    h.pick('hare',true,false)
    const steps=Math.ceil(period*.09)
    for(let i=0;i<500&&h.phase==='hunt';i++){
      const a=delta(h.wolf.yaw,bearing(h.wolf,h.quarry))
      const k={...neutral(),up:Math.abs(a)<1,sprint:h.gap<9||h.running,left:a<-.055,right:a>.055}
      const strike=h.canStrike&&h.gap<2.8
      if(strike)h.attack()
      events.push({k,strike,gap:h.gap})
      for(let j=0;j<steps;j++)h.step(period/1000/steps,k)
    }
    assert.equal(h.phase,'feeding')
    return events
  }
  // A fresh player: the offline page, a manual clock and the usual readers.
  async function open(lang,options={}){
    const p=await browser.newPage({viewport:{width:1280,height:720},reducedMotion:'reduce',...options})
    watch(p)
    await p.context().setOffline(true)
    await p.route(url,route=>route.fulfill({status:200,body:offline,contentType:'text/html; charset=utf-8'}))
    clock(p)
    const tick=ms=>p.evaluate(ms=>window.frameTest(ms),ms)
    const text=async q=>(await p.locator(q).first().textContent())?.trim()
    const visible=q=>p.locator(q).first().isVisible()
    return {p,tick,text,visible,
      attr:(q,name)=>p.locator(q).first().getAttribute(name),
      snap:name=>p.screenshot({path:out+'/'+lang+'-'+name+'.jpg',quality:94}),
      same:async(q,expected)=>assert.equal(await text(q),expected,q),
      clean:async where=>assert.deepEqual(await leftovers(p),[],lang+' '+where+': text left in another language'),
      loadRound:async()=>{
        for(let i=0;i<12&&!await visible('#hud');i++){
          await p.waitForFunction(()=>window.waitingForDraw()||!document.querySelector('#error').hidden,undefined,{polling:100})
          if(await visible('#error'))throw new Error('WebGL initialization failed. '+errors.join('\n'))
          await tick(17)
        }
        assert.ok(await visible('#hud'),'the hunt starts')
        await tick(16)
      }}
  }
  for(const lang of languages){
    const {p,tick,text,attr,visible,snap,same,clean,loadRound}=await open(lang)
    const w=words[lang]
    // The task names the prey as the object of a sentence. Its verb depends on the hunt.
    const hunts=async kind=>assert.ok((await text('#job')).endsWith(w.prey[kind]),await text('#job'))
    // Every HUD block stays inside the viewport and clear of the others.
    async function course(){
      const issues=await p.evaluate(()=>{
        const nodes=['#objective','#timer','#strength','#scentBar','#toolbar','#course','#bite','#pin','#slow','#signal']
          .map(s=>document.querySelector(s)).filter(e=>e.getClientRects().length)
        const result=[]
        for(const [i,el] of nodes.entries()){
          const a=el.getBoundingClientRect()
          if(a.left<0||a.right>innerWidth||a.top<0||a.bottom>innerHeight||el.scrollWidth>el.clientWidth+1)result.push(el.id+' clipped')
          for(const other of nodes.slice(0,i)){
            const b=other.getBoundingClientRect()
            if(a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top)result.push([el.id,other.id])
          }
        }
        return result
      })
      assert.deepEqual(issues,[],JSON.stringify(p.viewportSize()))
    }
    async function race(events,period){
      const keys={up:'ArrowUp',left:'ArrowLeft',right:'ArrowRight',sprint:'ShiftLeft'}
      let down={},approach=false,signal=false
      for(const {k,strike,gap} of events){
        for(const [code,key] of Object.entries(keys)){
          if(k[code]&&!down[code])await p.keyboard.down(key)
          if(!k[code]&&down[code])await p.keyboard.up(key)
        }
        down=k
        if(!approach&&gap<8){
          approach=true
          await same('#slow span',w.slow)
          assert.match(await text('#command'),w.command)
          assert.ok(!await visible('#bite'))
          await course()
          await snap('approach')
        }
        if(strike){
          signal=true
          await same('#bite',w.space+w.cue)
          assert.ok(!await visible('#course'))
          await snap('jump')
          await p.keyboard.press('Space')
        }
        await tick(period)
        if(!await visible('#hud'))break
      }
      for(const key of Object.values(keys))await p.keyboard.up(key)
      assert.ok(approach&&signal,'the chase reached the prey and offered a jump')
    }

    await clock(p)
    await reveal(p)
    await p.goto(url)
    await p.evaluate(()=>document.fonts.ready)
    await tick(16)
    assert.equal(await p.evaluate(()=>document.documentElement.lang),'ru','a first visit keeps the source language')

    // Cover: pick the language with the toolbar control.
    await p.locator('#language').selectOption(lang)
    assert.equal(await p.evaluate(()=>document.documentElement.lang),lang)
    assert.equal(await attr('#language','aria-label'),w.language)
    await same('#start',w.start)
    await same('#targetName',w.any)
    await same('[data-level=easy]',w.easy)
    await same('[data-level=hard]',w.hard)
    await same('#modeInfo',w.note)
    await same('#place span',w.place)
    await same('#kicker span',w.kicker)
    await same('#cover main>p',w.tagline)
    await same('h1',brand)
    assert.equal(await attr('#toolbar [data-action=settings]','title'),w.settings)
    assert.equal(await attr('#toolbar [data-action=sound]','aria-label'),w.mute)
    assert.equal(await attr('#toolbar [data-action=fullscreen]','title'),w.fullscreen)
    // The pause button has one child node and a tooltip that differs from its label.
    assert.equal(await attr('#toolbar [data-action=pause]','title'),w.pauseKey,'a tooltip and a label never share one entry')
    assert.equal(await attr('#toolbar [data-action=pause]','aria-label'),w.pause)
    assert.equal(await attr('#progress','aria-label'),w.files)
    assert.match(await p.locator('#legend').innerText(),w.jump)
    // In full screen the button offers the way back. It must keep doing so after a switch.
    const other=languages.find(x=>x!==lang)
    await p.evaluate(()=>{
      Object.defineProperty(document,'fullscreenElement',{configurable:true,get:()=>document.documentElement})
      document.dispatchEvent(new Event('fullscreenchange'))
    })
    assert.equal(await attr('#toolbar [data-action=fullscreen]','title'),w.exitFull)
    await p.locator('#language').selectOption(other)
    assert.equal(await attr('#toolbar [data-action=fullscreen]','title'),words[other].exitFull,'the tooltip follows the language')
    assert.equal(await attr('#toolbar [data-action=fullscreen]','aria-label'),words[other].exitFull,'the label follows the language')
    await p.locator('#language').selectOption(lang)
    assert.equal(await attr('#toolbar [data-action=fullscreen]','title'),w.exitFull)
    await p.evaluate(()=>{
      delete document.fullscreenElement
      document.dispatchEvent(new Event('fullscreenchange'))
    })
    assert.equal(await attr('#toolbar [data-action=fullscreen]','title'),w.fullscreen)
    await clean('cover')
    assert.ok((await p.evaluate(()=>localStorage.getItem('sled.1'))).includes('"lang":"'+lang+'"'),'the choice is stored')
    await snap('menu')
    console.log(lang,'cover:',(await p.locator('#cover main').innerText()).replace(/\s+/g,' ').slice(0,100))

    // Guide and settings, opened with real clicks.
    await p.click('#cover [data-action=guide]')
    await same('#guideTitle',w.guide)
    await same('[data-animal=hare] strong',w.hare)
    await same('[data-animal=hare] span',w.hareText)
    await same('[data-animal=roe] strong',w.roe)
    await same('#guide [data-animal=auto]','0'+w.any)
    assert.equal(await attr('#guide .exit','aria-label'),w.close)
    // The arrows of the tape are named in the language of the interface.
    assert.equal(await attr('#guide [data-step="-1"]','aria-label'),w.previous)
    assert.equal(await attr('#guide [data-step="1"]','aria-label'),w.following)
    await clean('guide')
    await snap('guide')
    await p.click('[data-animal=roe]')
    assert.ok(!await visible('#guide'))
    await same('#targetName',w.roe)
    await p.click('#toolbar [data-action=settings]')
    await same('#prefTitle',w.settings)
    await same('label[for=quality]',w.graphics)
    assert.deepEqual((await p.locator('#quality option').allInnerTexts()).map(s=>s.trim()),[w.auto,...w.levels])
    await same('#settings h3',w.controls)
    await same('#settings dl:not(.mobile) dd',w.run)
    await same('#sources summary',w.sources)
    await same('#settings .primary',w.done)
    await clean('settings')
    await snap('settings')
    await p.click('#sources summary')
    assert.equal(await p.locator('#sources a:visible').count(),6)
    await snap('sources')
    await p.click('#settings .primary')
    assert.ok(!await visible('#settings'))
    await p.click('[data-level=hard]')
    await same('#modeInfo',w.hardNote)
    await p.click('[data-level=easy]')
    await same('#modeInfo',w.note)

    // The hunt.
    await p.click('#start')
    await loadRound()
    await same('#time','03:00')
    await same('#modeLabel',w.mode)
    await hunts('roe')
    await same('#strength small',w.stamina)
    await same('#scentBar span',w.scent)
    assert.match(await text('#command'),w.command)
    assert.match(await text('#distance'),w.metres)
    await same('#action',w.hold)
    assert.ok((await attr('#objective','aria-label')).endsWith(w.prey.roe+w.change))
    assert.equal(await attr('#toolbar [data-action=pause]','title'),w.pauseKey)
    assert.ok(!await visible('#language'),'its native list must not leave a hunt running')
    await clean('hunt')
    await course()
    await snap('hud')
    await p.keyboard.press('Tab')
    await tick(16)
    await hunts('boar')
    await p.keyboard.press('Digit1')
    await tick(16)
    await hunts('hare')
    await p.click('#objective')
    assert.ok(await visible('#guide'))
    await tick(8000)
    await p.click('[data-animal=fox]')
    await hunts('fox')
    // The left key alone takes a short step towards the first mature spruce.
    await p.keyboard.press('Digit1')
    await p.keyboard.down('ArrowLeft')
    await tick(460)
    await p.keyboard.up('ArrowLeft')
    await p.keyboard.press('Space')
    await tick(340)
    await same('#command',w.tree)
    await same('#action',w.keep)
    await snap('tree')
    await p.keyboard.down('ArrowUp')
    await tick(600)
    await p.keyboard.press('KeyE')
    await tick(550)
    assert.ok(await visible('#signal'))
    await same('#signal span',w.scentOn)
    await snap('scent')
    await p.keyboard.down('ShiftLeft')
    await tick(970)
    await p.keyboard.up('ShiftLeft')
    await p.keyboard.up('ArrowUp')
    await p.keyboard.press('Space')
    await tick(445)
    assert.match(await text('#hint'),w.missed)
    await p.keyboard.press('Escape')
    assert.ok(await visible('#paused'))
    await same('#pauseTitle',w.pause)
    await same('#pauseNote',w.pauseNote)
    await same('#paused [data-action=resume]',w.resume)
    await same('#paused [data-action=restart]',w.restart)
    await same('#paused [data-action=menu]',w.menu)
    await clean('pause')
    await snap('pause')
    await p.click('#paused [data-action=settings]')
    assert.ok(await visible('#frameInfo'))
    const reading=await text('#frameInfo')
    assert.ok(w.levels.some(level=>reading.includes(level)),reading)
    await snap('stats')
    await p.keyboard.press('Escape')
    assert.ok(await visible('#paused'))
    await p.keyboard.press('Escape')
    assert.ok(await visible('#hud'))
    await tick(174000)
    assert.ok(await p.locator('#timer').evaluate(q=>q.classList.contains('urgent')))
    await tick(3400)
    await same('#finalTitle',w.timeout)
    await same('#finalText',w.lost)
    await same('#result [data-action=restart]',w.again)
    await same('#result [data-action=menu]',w.menu)
    await clean('timeout')
    await snap('timeout')
    console.log(lang,'guide, settings, HUD, hints, pause, graphics reading and timeout passed.')

    // The same keys catch the hare in every language. The next hunt draws
    // 1 + floor(random · 2^30) + rounds played, and this page has played one round.
    const drawn=7,period=100,actions=pursuit(drawn-1,period)
    // Seed and restart in one step, so that nothing else draws a random number first.
    await p.evaluate(drawn=>{
      const random=Math.random
      Math.random=()=>{Math.random=random;return (drawn-3+.25)/0x3fffffff}
      document.querySelector('#result [data-action=restart]').click()
    },drawn)
    await loadRound()
    await p.keyboard.press('Digit1')
    await race(actions,period)
    await tick(800)
    for(let i=0;i<10;i++)await tick(390)
    await tick(1000)
    await same('#finalTitle',w.caught)
    assert.match(await text('#finalText'),w.win)
    await clean('result')
    await snap('win')
    console.log(lang,'the shared input caught the hare:',await text('#finalText'))

    // Reload: the choice and the other settings survive, and the first visible text is translated.
    await p.click('#result [data-action=menu]')
    await p.click('[data-level=hard]')
    await p.reload()
    await p.evaluate(()=>document.fonts.ready)
    await tick(16)
    assert.deepEqual(await p.evaluate(()=>window.shown),{lang,start:w.start,visible:'visible'},'nothing was revealed untranslated')
    assert.equal(await p.locator('#language').inputValue(),lang)
    assert.equal(await attr('[data-level=hard]','aria-pressed'),'true')
    await same('#targetName',w.roe)
    await same('#modeInfo',w.hardNote)
    await clean('reload')
    await snap('reload')
    // Switching again keeps every screen right.
    for(const other of [...languages.filter(x=>x!==lang),lang]){
      await p.locator('#language').selectOption(other)
      await same('#start',words[other].start)
      await same('#targetName',words[other].roe)
      await same('#modeInfo',words[other].hardNote)
      await clean('switch to '+other)
    }
    // The opossum is a separate hunt, chosen by a row of its own.
    await p.click('#cover [data-action=guide]')
    await same('[data-animal=opossum]',w.opossum+w.separate)
    await clean('guide with the opossum')
    await p.click('[data-animal=opossum]')
    await same('#targetName',w.opossum)
    await p.click('#start')
    await loadRound()
    await hunts('opossum')
    await same('#modeLabel',w.hardMode)
    await clean('opossum hunt')
    await snap('opossum')
    // Only its own card is offered there, and key 0 cannot cancel the only target there is.
    await p.click('#objective')
    assert.ok(await visible('#guide'))
    for(const kind of ['hare','roe','boar','fox','auto'])assert.ok(!await visible(`[data-animal=${kind}]`),kind+' is offered in the separate hunt')
    assert.equal(await attr('[data-animal=opossum]','aria-pressed'),'true')
    await p.keyboard.press('Digit0')
    await tick(17)
    assert.ok(await visible('#hud'))
    await tick(1100)
    await hunts('opossum')
    await p.keyboard.press('Escape')
    await same('#pauseNote',w.hardMode+' · '+w.opossum)
    // Leaving it brings the ordinary choice back, and the opossum is never remembered.
    await p.click('#paused [data-action=menu]')
    await same('#targetName',w.roe)
    assert.ok(!(await p.evaluate(()=>localStorage.getItem('sled.1'))).includes('opossum'),'the opossum is not remembered')
    await clean('menu')
    console.log(lang,'opossum: card, separate hunt, key 0 and return to the ordinary choice passed.')
    assert.deepEqual(errors,[],lang)
    await p.close()
  }
  console.log('Russian, English and Simplified Chinese passed the offline game.')

  // A phone names its on-screen controls instead of keys.
  for(const lang of languages){
    const {p,tick,attr,snap,visible,same,clean,loadRound}=await open(lang,{viewport:{width:844,height:390},isMobile:true,hasTouch:true})
    const w=words[lang]
    await p.goto(url)
    await p.evaluate(()=>document.fonts.ready)
    await tick(16)
    assert.equal(await p.evaluate(()=>document.documentElement.classList.contains('touch')),true)
    await p.locator('#language').selectOption(lang)
    await same('#modeInfo',w.stickNote)
    await same('#legend .mobile',w.left)
    assert.equal(await attr('#world','aria-label'),w.stickCanvas)
    await clean('phone cover')
    await snap('phone-menu')
    await p.tap('#toolbar [data-action=settings]')
    await same('#settings>p.mobile',w.touchHelp)
    await same('#settings dl.mobile dd',w.turnSmooth)
    assert.ok(!await visible('#settings>dl:not(.mobile)'),'a phone hides the keyboard list')
    await clean('phone settings')
    await snap('phone-settings')
    await p.tap('#settings .exit')
    await p.tap('#start')
    await loadRound()
    await same('#jump span',w.padJump)
    await same('#sprint',w.padSprint)
    assert.equal(await attr('#stick','aria-label'),w.stickLabel)
    await same('#action',w.stickUp)
    await clean('phone hunt')
    await snap('phone-hud')
    // Normal mode is where the hints appear.
    await p.tap('#toolbar [data-action=pause]')
    assert.ok(await visible('#paused'))
    await p.tap('#paused [data-action=menu]')
    await p.tap('[data-level=normal]')
    await p.tap('#start')
    await loadRound()
    await p.tap('#objective')
    assert.ok(await visible('#guide'))
    await p.tap('[data-animal=hare]')
    await tick(17)
    await same('#hint',w.chosen)
    await tick(4600)
    await same('#hint',w.scentHint)
    await snap('phone-hint')
    assert.deepEqual(errors,[],lang)
    await p.close()
    console.log(lang,'phone: cover, settings, on-screen controls and hints passed.')
  }

  // The web build keeps its size by loading the translations from a separate file.
  const web=readFileSync('dist/web/index.html','utf8')
  const tag=/<script src="\.?(\/assets\/i18n-[a-f0-9]+\.js)" charset="utf-8"><\/script>/.exec(web)
  assert.ok(tag,'translations load from a separate file')
  assert.ok(web.indexOf('<meta charset="utf-8">')<web.indexOf(tag[0]),'the document declares UTF-8 before any script')
  assert.ok(web.indexOf(tag[0])<web.indexOf('</head>'),'translations precede all markup')
  assert.ok(!/\\u04[0-9a-f]{2}/i.test(web),'source text is UTF-8, not escapes')
  assert.ok(statSync('dist/web'+tag[1]).isFile())
  let release=()=>{},engineFailures=0,engineGate=()=>{},dropTranslations=false,slow=false
  const cut=web.indexOf('<section id="hud"')
  const server=createServer(async(req,res)=>{
    const path=req.url.split('?')[0]
    if(dropTranslations&&path===tag[1])return res.writeHead(404).end()
    // Held until the hunt starts, so that the background download and the click share this one failed request.
    if(path.endsWith('.js')&&path!==tag[1]&&engineFailures>0){
      engineFailures--
      await new Promise(resolve=>{engineGate=resolve})
      return res.writeHead(503).end('offline')
    }
    if((path==='/index.html'||path==='/')&&slow){
      // Hold back the second half of a slow response until the test releases it.
      const held=Promise.withResolvers()
      release=()=>{release=()=>{};held.resolve()}
      res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'})
      res.write(web.slice(0,cut))
      await held.promise
      return res.end(web.slice(cut))
    }
    serve(req,res)
  })
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  const origin='http://127.0.0.1:'+server.address().port
  try{
    const response=await fetch(origin+tag[1])
    assert.match(response.headers.get('content-type'),/text\/javascript; charset=utf-8/)
    assert.match(response.headers.get('cache-control'),/immutable/)
    assert.match(await response.text(),/^window\.i18n=\{"Зимняя тайга\. Управляйте волком стрелками\."/)
    for(const lang of ['zh-Hans','en']){
      const p=await browser.newPage({viewport:{width:1280,height:720},reducedMotion:'reduce'})
      watch(p)
      await p.addInitScript(lang=>localStorage.setItem('sled.1',JSON.stringify({lang})),lang)
      await reveal(p)
      slow=true
      // Only the first half of the HTML has arrived.
      const navigation=p.goto(origin+'/',{waitUntil:'commit'})
      await p.waitForFunction(src=>performance.getEntriesByType('resource').some(r=>r.name.endsWith(src)),tag[1])
      await p.waitForFunction(()=>document.querySelector('#cover'))
      assert.ok(await p.evaluate(()=>document.documentElement.classList.contains('pending')))
      assert.equal(await p.evaluate(()=>getComputedStyle(document.querySelector('#cover')).visibility),'hidden')
      assert.equal(await p.evaluate(()=>window.shown),undefined)
      await p.screenshot({path:out+'/'+lang+'-web-waiting.jpg',quality:94})
      release()
      await navigation
      await p.waitForFunction(()=>window.shown)
      assert.deepEqual(await p.evaluate(()=>window.shown),{lang,start:words[lang].start,visible:'visible'})
      await p.evaluate(()=>document.fonts.ready)
      // Cyrillic arrived intact: the key of the Russian source text matches in the browser.
      assert.deepEqual(await p.evaluate(()=>[typeof window.i18n['Начать охоту'],window.i18n['Начать охоту']]),['object',['Start the hunt','开始狩猎']])
      await p.locator('#language').selectOption(lang)
      assert.equal(await p.locator('#start').textContent(),words[lang].start)
      assert.deepEqual(await leftovers(p),[])
      // Real glyphs, not empty boxes: their ink differs from that of unsupplied characters.
      const ink=await glyphs(p)
      for(const [name,count] of Object.entries({han:ink.han,cyrillic:ink.cyrillic}))
        assert.ok(count>0&&!ink.none.includes(count),name+' is drawn as a missing-character box')
      await p.screenshot({path:out+'/'+lang+'-web.jpg',quality:94})
      console.log(lang,'web build: held-back HTML revealed nothing untranslated, translations decoded, glyph ink',ink.han,ink.cyrillic,'against',ink.none.join('/'))
      await p.close()
    }
    slow=false
    // A failed download is named in the chosen language and can be retried.
    for(const lang of ['en','zh-Hans']){
      const p=await browser.newPage({viewport:{width:1280,height:720},reducedMotion:'reduce'})
      watch(p)
      await p.addInitScript(lang=>localStorage.setItem('sled.1',JSON.stringify({lang})),lang)
      engineFailures=1
      await p.goto(origin+'/',{waitUntil:'domcontentloaded'})
      await p.click('#start')
      await p.waitForFunction(()=>document.getElementById('progress').value>0)
      engineGate()
      await p.waitForSelector('#error [data-action=retry]')
      const [title,text,again]=words.broken[lang]
      assert.equal(await p.locator('#errorTitle').textContent(),title)
      assert.equal(await p.locator('#errorText').textContent(),text)
      assert.equal(await p.locator('#error [data-action=retry]').textContent(),again)
      assert.ok(!await p.locator('#error [data-action=reload]').isVisible())
      await p.screenshot({path:out+'/'+lang+'-web-error.jpg',quality:94})
      await p.click('#error [data-action=retry]')
      await p.waitForFunction(()=>!document.querySelector('#hud').hidden||!document.querySelector('#error').hidden,undefined,{timeout:85000})
      assert.ok(await p.locator('#hud').isVisible(),await p.locator('#errorText').textContent())
      assert.ok((await p.locator('#job').textContent()).endsWith(words[lang].prey.hare),await p.locator('#job').textContent())
      assert.deepEqual(await leftovers(p),[])
      await p.screenshot({path:out+'/'+lang+'-web-hud.jpg',quality:94})
      assert.deepEqual(errors,[])
      await p.close()
      console.log(lang,'web build: a failed download is reported and recovers.')
    }
    // Without the translation file the game is still playable in its source language.
    dropTranslations=true
    const p=await browser.newPage({viewport:{width:1280,height:720},reducedMotion:'reduce'})
    watch(p)
    await p.addInitScript(()=>localStorage.setItem('sled.1',JSON.stringify({lang:'en'})))
    await p.goto(origin+'/',{waitUntil:'domcontentloaded'})
    assert.equal(await p.evaluate(()=>window.i18n),undefined)
    assert.equal(await p.locator('#start').textContent(),'Начать охоту')
    assert.equal(await p.evaluate(()=>getComputedStyle(document.querySelector('#cover')).visibility),'visible')
    assert.ok(await p.locator('#start').isEnabled())
    await p.screenshot({path:out+'/web-without-translations.jpg',quality:94})
    await p.close()
    console.log('A missing translation file leaves a playable Russian menu.')
  }finally{
    release()
    server.closeAllConnections()
    server.close()
  }
  console.log('Russian, English and Simplified Chinese passed in the offline and the web build.')
}catch(error){
  console.error(errors)
  throw error
}finally{
  await browser.close()
}
