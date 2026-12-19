export type Role = 'student' | 'teacher'

export type Account = {
  name: string
  id: string
  role: Role
  passwordHash: string
  createdAt: string
}

export type PracticeAttempt = {
  id: string
  studentId: string
  moduleId: number
  score: number
  total: number
  difficulty: 'easy' | 'standard' | 'hard'
  answers: Array<{questionId:string; correct:boolean}>
  createdAt: string
}

export type Submission = {
  id:string
  studentId:string
  kind:'daily'|'real-life'
  text:string
  status:'submitted'|'verified'|'returned'
  createdAt:string
  verifiedAt?:string
  teacherNote?:string
}

export type LessonCompletion = {
  id:string
  studentId:string
  moduleId:number
  lessonId:string
  completedAt:string
  activityResult:string
  knowledgeCheckCorrect:boolean
  score:number
}

export type Observation = {
  id:string
  studentId:string
  teacherId:string
  text:string
  createdAt:string
}

export type StudentRewards = {
  studentId:string
  xp:number
  awardedPracticeAchievements:string[]
  earnedBadgeIds:string[]
  updatedAt:string
}

export function normalizeRole(role:unknown):Role|null{
  if(typeof role !== 'string') return null
  const normalized=role.trim().toLowerCase()
  return normalized==='student'||normalized==='teacher'?normalized:null
}

function storage<T>(key:string,fallback:T):T{
  try { const raw=localStorage.getItem(key); return raw ? JSON.parse(raw) as T : fallback } catch { return fallback }
}
function save(key:string,value:unknown){ localStorage.setItem(key,JSON.stringify(value)) }

export async function hashPassword(password:string){
  const bytes=new TextEncoder().encode(password)
  const digest=await crypto.subtle.digest('SHA-256',bytes)
  return Array.from(new Uint8Array(digest)).map(b=>b.toString(16).padStart(2,'0')).join('')
}

export function accounts(){
  return storage<unknown[]>('learnable.accounts',[]).flatMap(value=>{
    if(!value || typeof value !== 'object') return []
    const account=value as Partial<Account>
    const role=normalizeRole(account.role)
    if(!role || typeof account.id !== 'string' || typeof account.name !== 'string' || typeof account.passwordHash !== 'string') return []
    return [{name:account.name,id:account.id,role,passwordHash:account.passwordHash,createdAt:typeof account.createdAt==='string'?account.createdAt:''}]
  })
}
export function saveAccount(account:Account){
  const role=normalizeRole(account.role)
  if(!role) throw new Error('Invalid account role')
  const normalized={...account,role}
  const all=accounts()
  const i=all.findIndex(a=>a.id===account.id && a.role===normalized.role)
  if(i>=0) all[i]=normalized; else all.push(normalized)
  save('learnable.accounts',all)
  // Compatibility for current profile consumers.
  const profiles=all.map(({name,id,role})=>({name,id,role}))
  save('learnable.registeredProfiles',profiles)
}

export function authenticateAccount(id:string,passwordHash:string,preferredRole?:Role){
  const matches=accounts().filter(account=>account.id===id && account.passwordHash===passwordHash)
  if(!matches.length) return null
  if(preferredRole) return matches.find(account=>account.role===preferredRole) || null
  if(matches.length===1) return matches[0]
  return null
}

export function validSession(session:unknown){
  if(!session || typeof session !== 'object') return null
  const candidate=session as {id?:unknown;name?:unknown;role?:unknown,demo?:unknown,simpleAccess?:unknown}
  const role=normalizeRole(candidate.role)
  if(typeof candidate.id !== 'string' || !role) return null
  if(candidate.simpleAccess===true && candidate.id.trim()){
    const account=accounts().find(account=>account.id===candidate.id && account.role===role)
    return {name:account?.name || (typeof candidate.name==='string'?candidate.name:(role==='teacher'?'Teacher':'Student')),id:candidate.id,role,simpleAccess:true}
  }
  if(candidate.demo===true){
    const demoId=role==='teacher'?'demo-teacher':'demo-student'
    if(candidate.id!==demoId) return null
    return {name:role==='teacher'?'Demo Teacher':'Demo Student',id:demoId,role,demo:true}
  }
  const account=accounts().find(account=>account.id===candidate.id && account.role===role)
  if(!account) return null
  return {name:account.name,id:account.id,role:account.role}
}
export function attempts(studentId?:string){
  const all=storage<PracticeAttempt[]>('learnable.practiceAttempts',[])
  return studentId ? all.filter(a=>a.studentId===studentId) : all
}
export function saveAttempt(attempt:PracticeAttempt){
  const all=storage<PracticeAttempt[]>('learnable.practiceAttempts',[])
  all.push(attempt); save('learnable.practiceAttempts',all)
  syncRewards(attempt.studentId)
}
export function submissions(studentId?:string){
  const all=storage<Submission[]>('learnable.submissions',[])
  return studentId ? all.filter(s=>s.studentId===studentId) : all
}
export function saveSubmission(submission:Submission){
  const all=storage<Submission[]>('learnable.submissions',[])
  all.push(submission); save('learnable.submissions',all)
}

export function updateSubmission(id:string,update:Partial<Submission>){
  const all=storage<Submission[]>('learnable.submissions',[])
  const i=all.findIndex(s=>s.id===id)
  if(i>=0){all[i]={...all[i],...update};save('learnable.submissions',all)}
}

export function lessonCompletions(studentId?:string){
  const all=storage<LessonCompletion[]>('learnable.lessonCompletions',[])
  return studentId ? all.filter(c=>c.studentId===studentId) : all
}

export function completeLesson(completion:LessonCompletion){
  const all=storage<LessonCompletion[]>('learnable.lessonCompletions',[])
  if(all.some(c=>c.studentId===completion.studentId && c.lessonId===completion.lessonId)) return false
  all.push(completion)
  save('learnable.lessonCompletions',all)
  syncRewards(completion.studentId)
  return true
}

export function observations(studentId?:string){
  const all=storage<Observation[]>('learnable.observations',[])
  return studentId ? all.filter(o=>o.studentId===studentId) : all
}

export function saveObservation(observation:Observation){
  const all=storage<Observation[]>('learnable.observations',[])
  all.push(observation)
  save('learnable.observations',all)
}

export function masteryForStudent(studentId:string,moduleId:number){
  const moduleAttempts=attempts(studentId).filter(a=>a.moduleId===moduleId)
  if(!moduleAttempts.length) return 0
  const weighted=moduleAttempts.slice(-10).reduce((sum,a)=>sum+(a.total?a.score/a.total:0),0)/Math.min(moduleAttempts.length,10)
  return Math.round(weighted*100)
}

export function masteryLevel(score:number){
  if(score>=85) return 'Mastered'
  if(score>=60) return 'Proficient'
  if(score>=25) return 'Developing'
  return 'Beginner'
}

export function earnedBadges(studentId:string){
  const completions=lessonCompletions(studentId)
  const practiceAttempts=attempts(studentId)
  const moduleMasteries=[0,1,2,3,4].map(moduleId=>masteryForStudent(studentId,moduleId))
  const ids:string[]=[]
  if(completions.length>=1) ids.push('first-lesson')
  if(practiceAttempts.some(a=>a.total>0 && a.score/a.total>=.8)) ids.push('practice-star')
  if(moduleMasteries[1]>=85) ids.push('safety-champion')
  const activityDates=new Set([...completions.map(c=>c.completedAt.slice(0,10)),...practiceAttempts.map(a=>a.createdAt.slice(0,10))])
  if(activityDates.size>=3) ids.push('consistent-learner')
  if(moduleMasteries.every(score=>score>=85)) ids.push('independent-star')
  return ids
}

export function syncRewards(studentId:string){
  const completions=lessonCompletions(studentId)
  const practiceAttempts=attempts(studentId)
  const previous=storage<StudentRewards[]>('learnable.rewards',[]).find(r=>r.studentId===studentId)
  const achievements:string[]=[]
  practiceAttempts.forEach(a=>{
    const accuracy=a.total?a.score/a.total:0
    if(!achievements.includes(`practice-module-${a.moduleId}`)) achievements.push(`practice-module-${a.moduleId}`)
    if(accuracy>=.8 && !achievements.includes(`practice-80-module-${a.moduleId}`)) achievements.push(`practice-80-module-${a.moduleId}`)
    if(accuracy>=1 && !achievements.includes(`practice-perfect-module-${a.moduleId}`)) achievements.push(`practice-perfect-module-${a.moduleId}`)
  })
  const practiceAwards=achievements.map(id=>previous?.awardedPracticeAchievements.includes(id)?id:id)
  const xp=completions.length*100+practiceAwards.reduce((sum,id)=>sum+(id.startsWith('practice-perfect')?25:id.startsWith('practice-80')?20:10),0)
  const badges=earnedBadges(studentId)
  const rewards:StudentRewards={studentId,xp,awardedPracticeAchievements:Array.from(new Set(practiceAwards)),earnedBadgeIds:badges,updatedAt:new Date().toISOString()}
  const all=storage<StudentRewards[]>('learnable.rewards',[])
  const i=all.findIndex(r=>r.studentId===studentId)
  if(i>=0) all[i]=rewards; else all.push(rewards)
  save('learnable.rewards',all)
  return rewards
}

export function rewards(studentId:string){
  return syncRewards(studentId)
}

export function levelForXp(xp:number){
  if(xp>=1000) return 'Champion'
  if(xp>=600) return 'Independent Star'
  if(xp>=300) return 'Learner'
  if(xp>=100) return 'Explorer'
  return 'Beginner'
}

