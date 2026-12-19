import { createContext, useContext, useEffect, useMemo, useState } from 'react'
import type { ReactNode, CSSProperties, FormEvent } from 'react'
import { BrowserRouter, Navigate, NavLink, Route, Routes, useNavigate, useParams } from 'react-router-dom'
import {
  ArrowLeft, ArrowRight, BarChart3, Bell, BookOpen, Check, ChevronDown, CircleHelp,
  Coins, GraduationCap, HeartPulse, Languages, Pause, Play, RotateCcw,
  Search, Settings, ShieldCheck, ShoppingBag, Sparkles, Square, Users, Volume2, VolumeX,
} from 'lucide-react'
import './App.css'
import en from './locales/en.json'
import kn from './locales/kn.json'
import hi from './locales/hi.json'
import te from './locales/te.json'
import ta from './locales/ta.json'
import ml from './locales/ml.json'
import mr from './locales/mr.json'
import bn from './locales/bn.json'
import { accounts, attempts, completeLesson, earnedBadges, hashPassword, lessonCompletions, levelForXp, masteryForStudent, masteryLevel, normalizeRole, observations, rewards, saveAccount, saveAttempt, saveObservation, validSession } from './services'
import { curriculum, localizedLesson, phrases } from './curriculum'
import type { Locale as CurriculumLocale } from './curriculum'

type Locale = 'en'|'kn'|'hi'|'te'|'ta'|'ml'|'mr'|'bn'
type Translation = typeof en

const locales: Record<Locale, Translation> = { en, kn, hi, te, ta, ml, mr, bn } as Record<Locale, Translation>
const languageNames: Record<Locale,string> = { en:'English',kn:'ಕನ್ನಡ',hi:'हिन्दी',te:'తెలుగు',ta:'தமிழ்',ml:'മലയാളം',mr:'मराठी',bn:'বাংলা' }
const speechLocales: Record<Locale,string> = { en:'en-IN',kn:'kn-IN',hi:'hi-IN',te:'te-IN',ta:'ta-IN',ml:'ml-IN',mr:'mr-IN',bn:'bn-IN' }

const moduleIcons = [ShoppingBag, ShieldCheck, Users, HeartPulse, GraduationCap]
const moduleColors = ['#7657d9','#ef8f67','#5997dc','#55a58a','#d49a35']

function readStorage<T>(key:string, fallback:T):T {
  try { const value = localStorage.getItem(key); return value ? JSON.parse(value) : fallback } catch { return fallback }
}
function writeStorage(key:string,value:unknown){ localStorage.setItem(key,JSON.stringify(value)) }

type RegisteredProfile={name:string,id:string,role:'student'|'teacher'}

function registeredProfiles():RegisteredProfile[]{
  return accounts().map(account=>({
    name:account.name,
    id:account.id,
    role:account.role,
  }))
}

function AppShell(){
  const [locale,setLocale] = useState<Locale>((localStorage.getItem('learnable.locale') as Locale)||'en')
  const initialSession=readStorage<any>('learnable.session',null)
  const initialStudent=initialSession?.id || 'anonymous'
  const initialPrefs=readStorage<any>(`learnable.voicePrefs.${initialStudent}`,{voiceOn:false,speed:1,voiceName:''})
  const [studentId,setStudentId] = useState(initialStudent)
  const [voiceOn,setVoiceOn] = useState(Boolean(initialPrefs.voiceOn))
  const [speed,setSpeed] = useState(initialPrefs.speed ?? 1)
  const [voiceName,setVoiceName] = useState(initialPrefs.voiceName ?? '')
  const t = locales[locale] || en
  useEffect(()=>{localStorage.setItem('learnable.locale',locale)},[locale])
  useEffect(()=>{
    writeStorage(`learnable.voicePrefs.${studentId}`,{voiceOn,speed,voiceName})
  },[studentId,voiceOn,speed,voiceName])
  useEffect(()=>{
    const loadStudent=()=>{
      const session=readStorage<any>('learnable.session',null)
      const id=session?.id || 'anonymous'
      const prefs=readStorage<any>(`learnable.voicePrefs.${id}`,{voiceOn:false,speed:1,voiceName:''})
      setStudentId(id); setVoiceOn(Boolean(prefs.voiceOn)); setSpeed(prefs.speed ?? 1); setVoiceName(prefs.voiceName ?? '')
    }
    window.addEventListener('learnable.session.changed',loadStudent)
    return ()=>window.removeEventListener('learnable.session.changed',loadStudent)
  },[])

  const voice = useMemo(()=>new VoiceEngine(locale,speed,voiceName,voiceOn),[locale,speed,voiceName,voiceOn])
  return <I18nContext.Provider value={{t,locale,setLocale,voice,voiceOn,setVoiceOn,speed,setSpeed,voiceName,setVoiceName}}>
    <Routes>
      <Route path="/login" element={<AuthPage mode="login" role="student" combined/>}/>
      <Route path="/register" element={<Navigate to="/student-register" replace/>}/>
      <Route path="/student-login" element={<Navigate to="/login" replace/>}/>
      <Route path="/teacher-login" element={<Navigate to="/login" replace/>}/>
      <Route path="/teacher/login" element={<Navigate to="/login" replace/>}/>
      <Route path="/student-register" element={<AuthPage mode="register" role="student"/>}/>
      <Route path="/teacher-register" element={<AuthPage mode="register" role="teacher"/>}/>
      <Route path="/teacher/register" element={<Navigate to="/teacher-register" replace/>}/>
      <Route path="/student/register" element={<Navigate to="/student-register" replace/>}/>
      <Route path="/dashboard" element={<Protected role="student"><Dashboard/></Protected>}/>
      <Route path="/module/:id" element={<Protected role="student"><ModulePage/></Protected>}/>
      <Route path="/daily-challenge" element={<Protected role="student"><DailyChallenge/></Protected>}/>
      <Route path="/real-life" element={<Protected role="student"><RealLifeTasks/></Protected>}/>
      <Route path="/settings" element={<Protected role="student"><SettingsPage/></Protected>}/>
      <Route path="/teacher" element={<Protected role="teacher"><TeacherDashboard/></Protected>}/>
      <Route path="*" element={<RoleFallback/>}/>
    </Routes>
  </I18nContext.Provider>
}

type Ctx={t:Translation,locale:Locale,setLocale:(l:Locale)=>void,voice:VoiceEngine,voiceOn:boolean,setVoiceOn:(v:boolean)=>void,speed:number,setSpeed:(v:number)=>void,voiceName:string,setVoiceName:(v:string)=>void}
const I18nContext = createContext<Ctx|null>(null)
function useI18n(){ const ctx=useContext(I18nContext); if(!ctx) throw new Error('i18n'); return ctx }

class VoiceEngine {
  locale:Locale; speed:number; voiceName:string; enabled:boolean
  lastText=''
  constructor(locale:Locale,speed:number,voiceName:string,enabled:boolean){this.locale=locale;this.speed=speed;this.voiceName=voiceName;this.enabled=enabled}
  stop(){window.speechSynthesis?.cancel()}
  speak(text:string, manual=false){
    if((!this.enabled && !manual) || !('speechSynthesis' in window)) return
    this.lastText=text
    this.stop()
    const utterance=new SpeechSynthesisUtterance(text)
    utterance.lang=speechLocales[this.locale]
    utterance.rate=this.speed
    const voices=window.speechSynthesis.getVoices()
    const selected=voices.find(v=>v.name===this.voiceName)||voices.find(v=>v.lang.toLowerCase().startsWith(speechLocales[this.locale].slice(0,2)))
    if(selected) utterance.voice=selected
    window.speechSynthesis.speak(utterance)
  }
  pause(){window.speechSynthesis?.pause()}
  resume(){window.speechSynthesis?.resume()}
  replay(){if(this.lastText)this.speak(this.lastText,true)}
}

function RoleFallback(){
  const session=validSession(readStorage<any>('learnable.session',null))
  if(!session) return <Navigate to="/login" replace/>
  return <Navigate to={session.role==='teacher'?'/teacher':'/dashboard'} replace/>
}

function Protected({children,role}:{children:ReactNode,role:'student'|'teacher'}){
  const session=validSession(readStorage<any>('learnable.session',null))
  if(!session) return <Navigate to="/login" replace/>
  if(normalizeRole(session.role)!==role) return <Navigate to={session.role==='teacher'?'/teacher':'/dashboard'} replace/>
  return children
}

function LanguageSelect(){
  const {locale,setLocale}=useI18n()
  return <label className="language-select"><Languages size={17}/><select value={locale} onChange={e=>setLocale(e.target.value as Locale)}>{(Object.keys(languageNames) as Locale[]).map(l=><option key={l} value={l}>{languageNames[l]}</option>)}</select><ChevronDown size={14}/></label>
}

function VoiceControls(){
  const {voice,voiceOn,setVoiceOn,speed,setSpeed,voiceName,setVoiceName,locale,t}=useI18n()
  const [open,setOpen]=useState(false)
  const [voices,setVoices]=useState<SpeechSynthesisVoice[]>([])
  useEffect(()=>{
    if(!('speechSynthesis' in window)) return
    const load=()=>setVoices(window.speechSynthesis.getVoices())
    load(); window.speechSynthesis.addEventListener?.('voiceschanged',load)
    return ()=>window.speechSynthesis.removeEventListener?.('voiceschanged',load)
  },[])
  const available=voices.filter(v=>v.lang.toLowerCase().startsWith(speechLocales[locale].slice(0,2)))
  return <div className="voice-controls">
    <button className={`voice-global ${voiceOn?'on':'off'}`} title={voiceOn?t.voiceOff:t.voiceOn} onClick={()=>{if(voiceOn)voice.stop();setVoiceOn(!voiceOn)}}>{voiceOn?<Volume2/>:<VolumeX/>}<span>{voiceOn?'🔊 Voice Assistance ON':'🔇 Voice Assistance OFF'}</span></button>
    <button className="icon-btn" title={t.listen} onClick={()=>voice.speak(document.querySelector('main')?.innerText||t.appName,true)}><Play/></button>
    <button className="icon-btn" title={t.pause} onClick={()=>voice.pause()}><Pause/></button>
    <button className="icon-btn" title={t.listen} onClick={()=>voice.resume()}><Play/></button>
    <button className="icon-btn" title={t.stop} onClick={()=>voice.stop()}><Square/></button>
    <button className="icon-btn" title={t.replay} onClick={()=>voice.replay()}><RotateCcw/></button>
    <button className="icon-btn" onClick={()=>setOpen(!open)}><Settings/></button>
    {open&&<div className="voice-popover">
      <strong>{t.voiceSettings}</strong>
      <label>{t.speed}<input type="range" min=".7" max="1.3" step=".1" value={speed} onChange={e=>setSpeed(Number(e.target.value))}/>{speed}x</label>
      <label>{t.voice}
        <select value={voiceName} onChange={e=>setVoiceName(e.target.value)}><option value="">{t.systemVoice}</option>{available.map(v=><option key={v.name} value={v.name}>{v.name}</option>)}</select>
      </label>
      {!available.length&&<small>{t.noLanguageVoice}</small>}
    </div>}
  </div>
}

function SpeakerButton({text,label='Listen'}:{text:string,label?:string}){
  const {voice}=useI18n()
  return <button className="speaker-button" type="button" title={label} aria-label={`${label}: ${text}`} onClick={()=>voice.speak(text,true)}><Volume2/></button>
}

function Brand(){
  const {t}=useI18n()
  return <div className="brand"><div className="brand-mark"><Sparkles/></div><div><b>{t.appName}</b><small>{t.taglineShort}</small></div></div>
}

function Topbar(){
  const {t}=useI18n(); const navigate=useNavigate()
  const logout=()=>{localStorage.removeItem('learnable.session');window.dispatchEvent(new Event('learnable.session.changed'));navigate('/login')}
  return <header className="topbar"><Brand/><div className="top-actions"><LanguageSelect/><VoiceControls/><Bell className="top-bell"/><button className="avatar" onClick={logout} title={t.logout}>AS</button></div></header>
}

function Sidebar(){
  const {t}=useI18n()
  const session=validSession(readStorage<any>('learnable.session',null))
  if(session?.role !== 'student') return null
  return <aside className="sidebar">
    <nav>
      <NavLink to="/dashboard"><BookOpen/><span>{t.dashboard}</span></NavLink>
      <NavLink to="/dashboard"><BarChart3/><span>{t.myProgress}</span></NavLink>
      <NavLink to="/daily-challenge"><Sparkles/><span>{t.dailyChallenge || 'Daily challenge'}</span></NavLink>
      <NavLink to="/real-life"><ShoppingBag/><span>{t.realLifeTasks || 'Real-life tasks'}</span></NavLink>
      <NavLink to="/settings"><Settings/><span>{t.studentSettings || 'Student settings'}</span></NavLink>
    </nav>
    <div className="sidebar-help"><CircleHelp/><div><b>{t.needHelp}</b><small>{t.askTeacher}</small></div></div>
  </aside>
}

function AppLayout({children}:{children:ReactNode}){return <><Topbar/><Sidebar/><main className="main">{children}</main></>}

function TeacherSidebar(){
  return <aside className="sidebar teacher-sidebar">
    <nav>
      <a href="#teacher-overview"><BarChart3/><span>Overview</span></a>
      <a href="#student-list"><Users/><span>Students</span></a>
      <a href="#submissions"><BookOpen/><span>Submissions</span></a>
      <a href="#observations"><Settings/><span>Observations</span></a>
    </nav>
  </aside>
}

function TeacherLayout({children}:{children:ReactNode}){return <><Topbar/><TeacherSidebar/><main className="teacher-layout-main">{children}</main></>}

function AuthPage({mode,role,combined=false}:{mode:'login'|'register',role:'student'|'teacher',combined?:boolean}){
  const {t}=useI18n(); const navigate=useNavigate()
  const [selectedRole,setSelectedRole]=useState<'student'|'teacher'>(role)
  const [name,setName]=useState(''); const [id,setId]=useState('')
  const [password,setPassword]=useState('')
  const [error,setError]=useState('')
  const effectiveRole=combined?selectedRole:role
  const chooseRole=(nextRole:'student'|'teacher')=>{
    setSelectedRole(nextRole);setId('');setPassword('');setError('')
  }
  const submit=async (e:FormEvent)=>{
    e.preventDefault()
    setError('')
    if(mode==='login'){
      const enteredId=id.trim()
      const enteredPassword=password.trim()
      if(!enteredId){setError(effectiveRole==='teacher'?'Teacher ID is required.':'Student ID is required.');return}
      if(!enteredPassword){setError(effectiveRole==='teacher'?'Teacher Password is required.':'Student Password is required.');return}
      const session={
        name:effectiveRole==='teacher'?'Teacher':'Student',
        id:enteredId,
        role:effectiveRole,
        simpleAccess:true,
      }
      writeStorage('learnable.session',session)
      window.dispatchEvent(new Event('learnable.session.changed'))
      navigate(effectiveRole==='teacher'?'/teacher':'/dashboard')
      return
    }
    const enteredId=id.trim()
    if(!enteredId){setError(effectiveRole==='teacher'?'Teacher ID is required.':'Student ID is required.');return}
    if(password.length<6){setError('Password must be at least 6 characters.');return}
    const hash=await hashPassword(password)
    const existing=accounts().find(a=>a.id===enteredId && a.role===normalizeRole(effectiveRole))
    if(existing){setError('That ID is already registered for this role.');return}
    if(!name.trim()){setError('Full name is required.');return}
    saveAccount({name:name.trim(),id:enteredId,role:effectiveRole,passwordHash:hash,createdAt:new Date().toISOString()})
    const account=accounts().find(a=>a.id===enteredId && a.role===normalizeRole(effectiveRole))
    if(!account){setError('No account matches that ID and password.');return}
    const accountRole=normalizeRole(account.role)
    if(!accountRole){setError('The account has an invalid role.');return}
    const session={name:account.name,id:account.id,role:account.role}
    writeStorage('learnable.session',session)
    window.dispatchEvent(new Event('learnable.session.changed'))
    navigate(accountRole==='teacher'?'/teacher':'/dashboard')
  }
  const isTeacher=effectiveRole==='teacher'
  const pageHeading=isTeacher?(mode==='login'?'Teacher Login':'Teacher Registration'):(mode==='login'?'Student Login':'Student Registration')
  const idLabel=isTeacher?'Teacher ID':'Student ID'
  const passwordLabel=isTeacher?'Teacher Password':'Student Password'
  const submitLabel=isTeacher?(mode==='login'?'Login as Teacher':'Register as Teacher'):(mode==='login'?'Login as Student':'Register as Student')
  if(mode==='login'){
    return <div className="auth-page"><div className="auth-visual"><Brand/><div className="auth-illustration"><div className="orb one"/><div className="orb two"/><div className="person">🧑🏽‍🎓</div><div className="float-card">✓ {t.readyToLearn}</div></div><h1>{t.authHeadline}</h1><p>{t.authSubhead}</p></div>
      <div className="auth-form-wrap"><div className="auth-tools"><LanguageSelect/><VoiceControls/></div><form className="auth-form" onSubmit={submit}>
        <div className="role-choice" aria-label="Choose login role">
          <button type="button" className={effectiveRole==='student'?'active':''} onClick={()=>chooseRole('student')}><span aria-hidden="true">🎓</span><b>Student Login</b></button>
          <button type="button" className={effectiveRole==='teacher'?'active':''} onClick={()=>chooseRole('teacher')}><span aria-hidden="true">👩🏽‍🏫</span><b>Teacher Login</b></button>
        </div>
        <h2>{pageHeading}</h2>
        <label>{idLabel}<input value={id} onChange={e=>setId(e.target.value)} placeholder={`Enter your ${idLabel}`}/></label>
        <label>{passwordLabel}<input type="password" value={password} onChange={e=>setPassword(e.target.value)} placeholder={`Enter your ${passwordLabel}`}/></label>
        {error&&<div className="form-error" role="alert">{error}</div>}
        <button className="primary" type="submit">{isTeacher?'Login as Teacher':'Login as Student'}<ArrowRight/></button>
      </form></div>
    </div>
  }
  return <div className={`auth-page ${isTeacher?'teacher-auth':''}`}><div className="auth-visual"><Brand/><div className="auth-illustration"><div className="orb one"/><div className="orb two"/><div className="person">{isTeacher?'👩🏽‍🏫':'🧑🏽‍🎓'}</div><div className="float-card">✓ {t.readyToLearn}</div></div><h1>{t.authHeadline}</h1><p>{t.authSubhead}</p></div>
    <div className="auth-form-wrap"><div className="auth-tools"><LanguageSelect/><VoiceControls/></div><form className="auth-form" onSubmit={submit}>
      {combined&&<div className="role-choice" aria-label="Choose login role">
        <button type="button" className={effectiveRole==='student'?'active':''} onClick={()=>chooseRole('student')}><span aria-hidden="true">🎓</span><b>Student Login</b></button>
        <button type="button" className={effectiveRole==='teacher'?'active':''} onClick={()=>chooseRole('teacher')}><span aria-hidden="true">👩🏽‍🏫</span><b>Teacher Login</b></button>
      </div>}
      <h2>{pageHeading}</h2><p>{t.demoAuth}</p>
      {mode==='register'&&<label>{t.fullName}<input value={name} onChange={e=>setName(e.target.value)} required/></label>}
      <label>{idLabel}<input value={id} onChange={e=>setId(e.target.value)} placeholder={`Enter your ${idLabel}`} required/></label>
      <label>{passwordLabel}<input type="password" value={password} onChange={e=>setPassword(e.target.value)} required minLength={6}/></label>
      {error&&<div className="form-error" role="alert">{error}</div>}
      <button className="primary" type="submit">{submitLabel}<ArrowRight/></button>
      <p className="auth-switch">{isTeacher?'Already registered?':'Already have an account?'} <button type="button" onClick={()=>navigate(isTeacher?'/teacher-login':'/student-login')}>{isTeacher?'Teacher Login':'Student Login'}</button></p>
    </form></div>
  </div>
}

function Dashboard(){
  const {t,voice,locale}=useI18n(); const navigate=useNavigate()
  const session=readStorage<any>('learnable.session',{})
  const completions=lessonCompletions(session.id)
  const studentAttempts=attempts(session.id)
  const studentRewards=rewards(session.id)
  const mastery=[0,1,2,3,4].map(moduleId=>masteryForStudent(session.id,moduleId))
  const badges=earnedBadges(session.id)
  const badgeNames:Record<string,string>={
    'first-lesson':'First Lesson','practice-star':'Practice Star','safety-champion':'Safety Champion',
    'consistent-learner':'Consistent Learner','independent-star':'Independent Star'
  }
  const nextLesson=[0,1,2,3,4].flatMap(moduleId=>[0,1,2,3].map(lessonIndex=>({moduleId,lessonIndex,id:`module-${moduleId}-lesson-${lessonIndex+1}`}))).find(x=>!completions.some(c=>c.lessonId===x.id)) || {moduleId:0,lessonIndex:0,id:'module-0-lesson-1'}
  const nextLessonTitle=localizedLesson(nextLesson.moduleId,nextLesson.lessonIndex,locale as CurriculumLocale)
  const activities=[
    ...completions.map(c=>({kind:'Lesson',title:`Module ${c.moduleId+1} lesson`,date:c.completedAt})),
    ...studentAttempts.map(a=>({kind:'Practice',title:`Module ${a.moduleId+1}: ${a.score}/${a.total}`,date:a.createdAt}))
  ].sort((a,b)=>b.date.localeCompare(a.date)).slice(0,5)
  useEffect(()=>{voice.speak(`${t.goodMorning}. ${t.readyContinue}`)},[])
  return <AppLayout><section className="welcome"><div><p>{t.goodMorning}</p><h1>{session.name||'Student'} <span>👋</span></h1><p>{t.readyContinue}</p></div><div className="streak"><b>{studentRewards.xp} XP</b><small>{levelForXp(studentRewards.xp)}</small></div></section>
    <section className="continue-card"><div className="continue-art"><Coins/></div><div className="continue-copy"><small>{t.continueLearning}</small><h2>{nextLessonTitle.title}</h2><p>Recommended next lesson • {completions.length} of 20 lessons completed</p><div className="progress-row"><div className="progress"><i style={{width:`${completions.length*5}%`}}/></div><b>{completions.length*5}%</b></div></div><button className="primary" onClick={()=>navigate(`/module/${nextLesson.moduleId}`)}>{t.continue}<ArrowRight/></button></section>
    <section className="progress-summary"><div><b>{completions.length}/20</b><span>Lessons complete</span></div><div><b>{studentAttempts.length}</b><span>Practice attempts</span></div><div><b>{studentRewards.xp}</b><span>XP • {levelForXp(studentRewards.xp)}</span></div></section>
    <section className="table-card"><h2>Skill mastery</h2><div className="mastery-grid">{t.modules.map((m,i)=><div key={i}><b>{m.title}</b><span>{mastery[i]}% • {masteryLevel(mastery[i])}</span><div className="progress"><i style={{width:`${mastery[i]}%`}}/></div></div>)}</div></section>
    <section className="table-card"><h2>Earned badges</h2>{badges.length?<div className="badge-row">{badges.map(id=><span className="badge" key={id}>🏅 {badgeNames[id] || id}</span>)}</div>:<p>No badges earned yet. Complete a lesson or practice activity to begin.</p>}</section>
    <section className="table-card"><h2>Recent learning activities</h2>{activities.length?activities.map((a,i)=><div className="activity-row" key={i}><b>{a.kind}</b><span>{a.title}</span><small>{new Date(a.date).toLocaleDateString()}</small></div>):<p>No learning activities recorded yet.</p>}</section>
    <div className="section-heading"><div><h2>{t.exploreModules}</h2><p>{t.chooseSkill}</p></div><button className="text-btn">{t.viewAll}<ArrowRight/></button></div>
    <section className="module-grid">{t.modules.map((m:Translation['modules'][number],i:number)=>{const Icon=moduleIcons[i]; const moduleCompleted=completions.filter(c=>c.moduleId===i).length; return <article className="module-card" key={i} style={{'--accent':moduleColors[i]} as CSSProperties}><div className="module-icon"><Icon/></div><div className="module-meta"><span>4 lessons</span><span>{moduleCompleted}/4 complete</span></div><h3>{m.title}</h3><p>{m.description}</p><div className="progress"><i style={{width:`${moduleCompleted*25}%`}}/></div><button onClick={()=>navigate(`/module/${i}`)}>{moduleCompleted?t.continue:t.start}<ArrowRight/></button></article>})}</section>
  </AppLayout>
}

function ModulePage(){
  const {id='0'}=useParams(); const index=Number(id); const {t,voice,locale}=useI18n(); const navigate=useNavigate()
  const [tab,setTab]=useState<'learn'|'practice'>('learn')
  const [lessonIndex,setLessonIndex]=useState(0)
  const [activityResult,setActivityResult]=useState('')
  const [knowledgeAnswers,setKnowledgeAnswers]=useState<(number|null)[]>([null,null,null])
  const [lessonMessage,setLessonMessage]=useState('')
  const module=t.modules[index] || t.modules[0]; const Icon=moduleIcons[index]||BookOpen
  const lesson=localizedLesson(index,lessonIndex,locale as CurriculumLocale)
  const p=phrases[locale as CurriculumLocale]
  const session=readStorage<any>('learnable.session',{})
  const lessonId=`module-${index}-lesson-${lessonIndex+1}`
  const alreadyComplete=lessonCompletions(session.id).some(c=>c.lessonId===lessonId)
  const questions=[
    {prompt:p.question,options:[p.correct,p.incorrect,p.unrelated],correct:0},
    {prompt:p.appropriate,options:[p.appropriate,p.unsafe,p.unrelated],correct:0},
    {prompt:p.incorrect,options:[p.appropriate,p.unsafe,p.unrelated],correct:1}
  ]
  const finishLesson=()=>{
    if(activityResult.trim().length<10 || knowledgeAnswers.some((answer,i)=>answer!==questions[i].correct)){setLessonMessage(`${p.hint} ${p.incorrect}`);return}
    const added=completeLesson({id:`${session.id}-${lessonId}`,studentId:session.id,moduleId:index,lessonId,completedAt:new Date().toISOString(),activityResult:activityResult.trim(),knowledgeCheckCorrect:true,score:3})
    setLessonMessage(added?'Lesson completed. XP and achievements are updated.':'This lesson is already complete.')
  }
  useEffect(()=>{
    if(tab==='learn') voice.speak(`${lesson.title}. ${lesson.objective}. ${lesson.explanation}`)
    else voice.speak(`${module.practice.prompt} ${module.practice.options.join('. ')}`)
  },[tab,index,lessonIndex,locale])
  return <AppLayout><button className="back-btn" onClick={()=>navigate('/dashboard')}><ArrowLeft/> {t.backDashboard}</button>
    <section className="module-hero" style={{'--accent':moduleColors[index]} as CSSProperties}><div className="module-hero-icon"><Icon/></div><div><span>{t.module} {index+1}</span><h1>{module.title}<SpeakerButton text={`${module.title}. ${module.description}`}/></h1><p>{module.description}</p></div><button className="listen-btn" onClick={()=>voice.speak(`${module.title}. ${module.lesson}`,true)}><Volume2/> {t.listen}</button></section>
    <div className="lesson-list">{curriculum[index].map((englishLesson,i)=><button key={englishLesson.id} className={lessonIndex===i?'active':''} onClick={()=>{setLessonIndex(i);setActivityResult('');setKnowledgeAnswers([null,null,null]);setLessonMessage('')}}>{i+1}. {localizedLesson(index,i,locale as CurriculumLocale).title}{lessonCompletions(session.id).some(c=>c.lessonId===`module-${index}-lesson-${i+1}`)&&' ✓'}</button>)}</div>
    {lesson.coverage==='partial'&&<div className="translation-notice" role="status">Partial translation coverage: lesson titles/objectives and localized instructional framing are available, but this lesson-specific translation is not complete. No English text is silently substituted.</div>}
    <div className="module-tabs"><button className={tab==='learn'?'active':''} onClick={()=>setTab('learn')}>{t.learn}</button><button className={tab==='practice'?'active':''} onClick={()=>setTab('practice')}>{t.practice}</button></div>
    {tab==='learn'?<section className="lesson-layout"><article className="lesson-card"><span className="eyebrow">{t.lesson}</span><h2>{lesson.title}<SpeakerButton text={`${lesson.title}. ${lesson.objective}`}/></h2><p><b>{lesson.objective}</b></p><p>{lesson.explanation}<SpeakerButton text={lesson.explanation}/></p><div className="tip"><Sparkles/><div><b>{p.example}</b><p>{lesson.example}</p></div></div>
      <div className="guided-demo"><h3>{p.activity}</h3><div className="activity-visual">{lesson.visual}</div><p>{lesson.activity}</p><textarea value={activityResult} onChange={e=>setActivityResult(e.target.value)} placeholder={p.hint} /></div>
      <div className="knowledge-check"><h3>Knowledge check</h3>{questions.map((question,qIndex)=><div className="knowledge-question" key={qIndex}><p>{qIndex+1}. {question.prompt}</p>{question.options.map((option,oIndex)=><label key={option}><input type="radio" name={`knowledge-${index}-${lessonIndex}-${qIndex}`} checked={knowledgeAnswers[qIndex]===oIndex} onChange={()=>setKnowledgeAnswers(v=>v.map((a,i)=>i===qIndex?oIndex:a))}/> {option}</label>)}</div>)}</div>
      {lessonMessage&&<p role="status">{lessonMessage}</p>}
      <button className="primary" disabled={alreadyComplete} onClick={finishLesson}>{alreadyComplete?'Lesson complete':'Complete lesson'}</button>
    </article><aside className="lesson-aside"><h3>{p.activity}</h3><div className="activity-visual">{lesson.visual}</div><p>{lesson.activity}</p></aside></section>:
    <PracticeEngine module={module} index={index}/>}
  </AppLayout>
}

function DailyChallenge(){
  const {t,voice}=useI18n()
  const instruction='Today’s challenge: read a shop receipt and identify the total amount.'
  const [reflection,setReflection]=useState('')
  const [saved,setSaved]=useState(false)
  const submit=()=>{const session=readStorage<any>('learnable.session',{});if(!reflection.trim())return; const all=readStorage<any[]>('learnable.submissions',[]);all.push({id:`daily-${Date.now()}`,studentId:session.id,kind:'daily',text:reflection.trim(),status:'submitted',createdAt:new Date().toISOString()});writeStorage('learnable.submissions',all);setSaved(true)}
  useEffect(()=>{voice.speak(instruction)},[])
  return <AppLayout><section className="lesson-card"><span className="eyebrow">DAILY CHALLENGE</span><h2>{t.dailyChallenge || 'Daily challenge'}<SpeakerButton text={instruction} label="Daily challenge instruction"/></h2><p>{instruction}</p><label>Receipt total or explanation<textarea value={reflection} onChange={e=>setReflection(e.target.value)} /></label>{saved&&<p role="status">Submission saved.</p>}<button className="primary" onClick={submit} disabled={!reflection.trim()}>Submit challenge</button></section></AppLayout>
}

function RealLifeTasks(){
  const {t,voice}=useI18n()
  const instruction='Plan a short shopping trip: make a list, check the prices, and stay within a budget.'
  const [reflection,setReflection]=useState('')
  const [saved,setSaved]=useState(false)
  const submit=()=>{const session=readStorage<any>('learnable.session',{});if(!reflection.trim())return;const all=readStorage<any[]>('learnable.submissions',[]);all.push({id:`real-${Date.now()}`,studentId:session.id,kind:'real-life',text:reflection.trim(),status:'submitted',createdAt:new Date().toISOString()});writeStorage('learnable.submissions',all);setSaved(true)}
  useEffect(()=>{voice.speak(instruction)},[])
  return <AppLayout><section className="lesson-card"><span className="eyebrow">REAL-LIFE TASK</span><h2>{t.realLifeTasks || 'Real-life tasks'}<SpeakerButton text={instruction} label="Task instruction"/></h2><p>{instruction}</p><label>Your plan and reflection<textarea value={reflection} onChange={e=>setReflection(e.target.value)} /></label>{saved&&<p role="status">Submission saved and awaiting teacher verification.</p>}<button className="primary" onClick={submit} disabled={!reflection.trim()}>Submit task</button></section></AppLayout>
}

function SettingsPage(){
  const {t}=useI18n()
  return <AppLayout><section className="lesson-card"><span className="eyebrow">STUDENT SETTINGS</span><h1>{t.studentSettings || 'Student settings'}</h1><p>Choose whether voice assistance starts automatically and configure its playback.</p><VoiceControls/></section></AppLayout>
}

type PracticeQuestion={
  id:string
  type:'choice'|'matching'|'ordering'|'picture'|'scenario'
  prompt:string
  options:string[]
  correct:string|number|number[]
  hint:string
  explanation:string
  visual?:string
}

function PracticeEngine({module,index}:{module:any,index:number}){
  const {voice}=useI18n()
  const session=readStorage<any>('learnable.session',{})
  const history=attempts(session.id).filter(a=>a.moduleId===index)
  const recent=history.slice(-3)
  const recentAccuracy=recent.length?recent.reduce((sum,a)=>sum+a.score/a.total,0)/recent.length:.6
  const difficulty=recent.length>=2?(recentAccuracy<.5?'easy':recentAccuracy>.85?'hard':'standard'):'standard'
  const [questionIndex,setQuestionIndex]=useState(0)
  const [selected,setSelected]=useState<number|null>(null)
  const [ordering,setOrdering]=useState<number[]>([])
  const [submitted,setSubmitted]=useState(false)
  const [score,setScore]=useState(0)

  const localizedChoice:PracticeQuestion={id:`${index}-choice`,type:'choice',prompt:module.practice.prompt,options:module.practice.options,correct:module.practice.correct,hint:module.tip,explanation:module.lesson}
  const modulePromptBank=[
    {prompt:'Which item represents the safest way to spend within a budget?',options:['Buy the least useful item','Compare price and need','Spend all available money'],correct:1,hint:'Compare need and price before spending.',explanation:'A budget decision should compare usefulness and price rather than spending everything.'},
    {prompt:'Which action is safest near a road?',options:['Cross between parked cars','Use a marked crossing','Run behind a bus'],correct:1,hint:'Use a designated safe place to cross.',explanation:'Marked crossings and following signals reduce road risk.'},
    {prompt:'A person is speaking. What is respectful?',options:['Interrupt immediately','Listen before replying','Ignore them'],correct:1,hint:'Respectful communication includes listening.',explanation:'Listening helps the speaker feel respected and improves understanding.'},
    {prompt:'Which routine protects health?',options:['Wash hands before eating','Skip all meals','Share used toothbrushes'],correct:0,hint:'Clean hands reduce germs before meals.',explanation:'Handwashing before eating is a simple routine that helps prevent illness.'},
    {prompt:'What is useful for a multi-step task?',options:['Guess the order','Make a small checklist','Skip difficult steps'],correct:1,hint:'Breaking work into steps makes it manageable.',explanation:'A checklist helps remember sequence and complete tasks reliably.'}
  ]
  const modulePrompts=modulePromptBank[index] || modulePromptBank[0]
  const questions:PracticeQuestion[]=[
    localizedChoice,
    {id:`${index}-matching`,type:'matching',prompt:'Matching: choose the pair that belongs together.',options:[`${module.title} - relevant action`,`Unrelated item - irrelevant action`,`Random pair - unknown`],correct:0,hint:'Choose the pair directly related to this skill.',explanation:'The relevant skill and action are the meaningful pair.'},
    {id:`${index}-ordering`,type:'ordering',prompt:'Put these steps in a sensible order.',options:['Prepare','Act','Check'],correct:[0,1,2],hint:'Preparation comes before action and checking.',explanation:'A safe task normally follows prepare, act, then check.'},
    {id:`${index}-picture`,type:'picture',prompt:'Picture identification: choose the symbol that best matches this skill.',options:['🛒','🚦','💬','🪥','📋'],correct:index,hint:'Use the visual symbol associated with the module.',explanation:'The selected picture represents the module skill.'},
    {id:`${index}-scenario`,type:'scenario',prompt:modulePrompts.prompt,options:modulePrompts.options,correct:modulePrompts.correct,hint:modulePrompts.hint,explanation:modulePrompts.explanation}
  ]
  const activeQuestions=difficulty==='easy' ? questions.slice(0,3) : difficulty==='hard' ? questions : questions
  const question=activeQuestions[Math.min(questionIndex,activeQuestions.length-1)]

  function answerCorrect(){
    if(question.type==='ordering') return JSON.stringify(ordering)===JSON.stringify(question.correct)
    return selected===question.correct
  }
  function submitAnswer(){
    if(question.type==='ordering' ? ordering.length!==question.options.length : selected===null) return
    setSubmitted(true)
    if(answerCorrect()) setScore(v=>v+1)
  }
  function next(){
    if(questionIndex>=activeQuestions.length-1){
      const total=activeQuestions.length
      const finalScore=score+(answerCorrect()?1:0)
      saveAttempt({id:`${session.id}-${Date.now()}`,studentId:session.id,moduleId:index,score:finalScore,total,difficulty,answers:[],createdAt:new Date().toISOString()})
      setQuestionIndex(activeQuestions.length)
      return
    }
    setQuestionIndex(v=>v+1);setSelected(null);setOrdering([]);setSubmitted(false)
  }
  useEffect(()=>{voice.speak(question.prompt)},[questionIndex,difficulty])
  if(questionIndex>=activeQuestions.length) return <section className="practice-card"><h2>Practice complete</h2><p>Score: {score}/{activeQuestions.length}</p><button className="primary" onClick={()=>{setQuestionIndex(0);setScore(0);setSubmitted(false);setSelected(null);setOrdering([])}}>Retry</button></section>

  return <section className="practice-card">
    <small>{difficulty==='easy'?'Easier practice and hints enabled':difficulty==='hard'?'Harder practice enabled':'Standard practice'} — difficulty reason: {recent.length>=2?(recentAccuracy<.5?'recent accuracy was below 50%':recentAccuracy>.85?'recent accuracy was consistently above 85%':'recent accuracy was between 50% and 85%'):'starting difficulty'}</small>
    <h2>{question.prompt}<button className="speaker-button" onClick={()=>voice.speak(question.prompt,true)} aria-label="Listen to question">🔊</button></h2>
    {question.type==='ordering'?<div className="answers">{question.options.map((option,i)=><button key={option} onClick={()=>{if(!ordering.includes(i)&&ordering.length<question.options.length)setOrdering(v=>[...v,i])}}>{ordering.indexOf(i)>=0?`${ordering.indexOf(i)+1}. `:''}{option}</button>)}
      <button className="text-btn" onClick={()=>setOrdering([])}>Clear order</button>
    </div>:<div className="answers">{question.options.map((option,i)=><button key={option} className={selected===i?'selected':''} onClick={()=>setSelected(i)}>{option}</button>)}</div>}
    {!submitted&&<button className="primary" disabled={question.type==='ordering'?ordering.length!==question.options.length:selected===null} onClick={submitAnswer}>Check answer</button>}
    {submitted&&<div className={`feedback ${answerCorrect()?'good':'bad'}`}><b>{answerCorrect()? 'Correct':'Not quite'}</b><p>{question.explanation}</p><small>Hint: {question.hint}</small></div>}
    {submitted&&<button className="primary" onClick={next}>{questionIndex>=activeQuestions.length-1?'Finish':'Next'}</button>}
    <aside className="mithu-companion"><b>Mithu</b><p>{submitted?(answerCorrect()?`Good work — ${question.explanation}`:`Try again: ${question.hint}`):`Hint for this question: ${question.hint}`}</p></aside>
  </section>
}

function TeacherDashboard(){
  const {t}=useI18n(); const [query,setQuery]=useState('')
  const [selectedStudent,setSelectedStudent]=useState('')
  const [selectedOverview,setSelectedOverview]=useState('')
  const [observationText,setObservationText]=useState('')
  const session=readStorage<any>('learnable.session',{})
  const students=registeredProfiles().filter(p=>p.role==='student').map(p=>{
    const completions=lessonCompletions(p.id)
    const practiceAttempts=attempts(p.id)
    const scores=[0,1,2,3,4].map(moduleId=>masteryForStudent(p.id,moduleId))
    const avg=scores.length?Math.round(scores.reduce((sum,score)=>sum+score,0)/scores.length):0
    return {...p,completed:`${completions.length}/20`,avg,status:avg>=80?'On track':avg>0?'Needs support':'Not started',masteries:scores,badges:earnedBadges(p.id),attempts:practiceAttempts,completions}
  }).filter(s=>s.name.toLowerCase().includes(query.toLowerCase())||s.id.toLowerCase().includes(query.toLowerCase()))
  const average=students.length?Math.round(students.reduce((sum,s)=>sum+s.avg,0)/students.length):0
  const activeToday=students.filter(s=>s.status!=='Not started').length
  const submissions=readStorage<any[]>('learnable.submissions',[])
  const [revision,setRevision]=useState(0)
  const verify=(id:string)=>{const all=readStorage<any[]>('learnable.submissions',[]);const i=all.findIndex(s=>s.id===id);if(i>=0){all[i]={...all[i],status:'verified',verifiedAt:new Date().toISOString()};writeStorage('learnable.submissions',all);setRevision(v=>v+1)}}
  const saveTeacherObservation=()=>{if(!selectedStudent||!observationText.trim())return;saveObservation({id:`${selectedStudent}-${Date.now()}`,studentId:selectedStudent,teacherId:session.id,text:observationText.trim(),createdAt:new Date().toISOString()});setObservationText('')}
  void revision
  return <TeacherLayout><div id="teacher-overview" className="teacher-heading"><div><p>{t.teacherPortal}</p><h1>{session.name?`${session.name} — ${t.studentOverview}`:t.studentOverview}</h1></div></div>
    <div className="demo-banner">{t.teacherDemo}</div>
    <section className="stats-grid"><div><Users/><p>{t.totalStudents}</p><b>{students.length}</b></div><div><BarChart3/><p>{t.averageProgress}</p><b>{average}%</b></div><div><Check/><p>{t.activeToday}</p><b>{activeToday}</b></div></section>
    <section id="student-list" className="table-card"><div className="table-tools"><h2>{t.students}</h2><label><Search/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder={t.searchStudents}/></label></div>
      {students.length===0?<div className="empty-state"><b>No registered students yet</b><p>Student profiles will appear here after they register or sign in locally.</p></div>:<div className="table-wrap"><table><thead><tr><th>{t.student}</th><th>{t.modulesCompleted}</th><th>Mastery</th><th>Practice</th><th>Badges</th><th>{t.status}</th><th/></tr></thead><tbody>{students.map(s=><tr key={`${s.role}-${s.id}`}><td><div className="student-name"><span>{s.name.split(' ').map(n=>n[0]).join('').slice(0,2)}</span><div><b>{s.name}</b><small>{s.id}</small></div></div></td><td>{s.completed}</td><td>{s.masteries.map((v,i)=><small key={i}>M{i+1}: {v}% ({masteryLevel(v)})<br/></small>)}</td><td>{s.attempts.length} attempts</td><td>{s.badges.join(', ')||'None'}</td><td><span className={`status ${s.status==='Needs support'?'support':''}`}>{s.status}</span></td><td><button className="text-btn" onClick={()=>setSelectedOverview(s.id)}>View</button></td></tr>)}</tbody></table></div>}
    </section>
    {selectedOverview&&(()=>{const student=students.find(s=>s.id===selectedOverview);return student?<section className="table-card"><h2>{student.name} — individual progress</h2><p>Lessons: {student.completed} • Practice attempts: {student.attempts.length} • Average mastery: {student.avg}%</p><p>{student.masteries.map((v,i)=>`Module ${i+1}: ${v}% (${masteryLevel(v)}). `).join('')}</p><p>Badges: {student.badges.join(', ')||'None'}</p></section>:null})()}
    <section id="observations" className="table-card"><h2>Teacher observations</h2><label>Student<select value={selectedStudent} onChange={e=>setSelectedStudent(e.target.value)}><option value="">Select student</option>{students.map(s=><option value={s.id} key={s.id}>{s.name} ({s.id})</option>)}</select></label><textarea value={observationText} onChange={e=>setObservationText(e.target.value)} placeholder="Observation for this student" /><button className="primary" onClick={saveTeacherObservation} disabled={!selectedStudent||!observationText.trim()}>Save observation</button>{selectedStudent&&<div>{observations(selectedStudent).map(o=><p key={o.id}>{o.text} <small>{new Date(o.createdAt).toLocaleString()}</small></p>)}</div>}</section>
    <section id="submissions" className="table-card"><h2>Real-life submissions</h2>{submissions.length===0?<p>No submissions yet.</p>:submissions.filter(s=>s.kind==='real-life').map(s=><div className="submission-row" key={s.id}><b>{s.studentId}</b><span>{s.kind}</span><p>{s.text}</p><span>{s.status}</span>{s.status==='submitted'&&<button className="primary" onClick={()=>verify(s.id)}>Verify</button>}</div>)}</section>
    <section className="table-card"><h2>Daily challenge submissions</h2>{submissions.filter(s=>s.kind==='daily').length===0?<p>No daily challenge submissions.</p>:submissions.filter(s=>s.kind==='daily').map(s=><div className="submission-row" key={s.id}><b>{s.studentId}</b><p>{s.text}</p><span>{s.status}</span></div>)}</section>
  </TeacherLayout>
}

export default function App(){return <BrowserRouter><AppShell/></BrowserRouter>}
