import { FormEvent, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'

// Same accounts as Web-Evaluator: one login for both apps.
export default function Login() {
  const { session, loading } = useAuth()
  const [mode, setMode] = useState<'signin' | 'signup'>('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [fullName, setFullName] = useState('')
  const [msg, setMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  if (!loading && session) return <Navigate to="/" replace />

  async function submit(e: FormEvent) {
    e.preventDefault(); setBusy(true); setMsg(null)
    const { error } = mode === 'signin'
      ? await supabase.auth.signInWithPassword({ email: email.trim(), password })
      : await supabase.auth.signUp({ email: email.trim(), password, options: { data: { full_name: fullName } } })
    setBusy(false)
    if (error) setMsg(error.message)
    else if (mode === 'signup') setMsg('Check your email to confirm your account, then sign in.')
  }

  return (
    <div className="min-h-screen grid place-items-center p-6">
      <form onSubmit={submit} className="card w-full max-w-sm space-y-3">
        <img src="/mirai-logo.svg" alt="Mirai" className="h-8" />
        <h1 className="text-lg font-semibold">Mirai Internships</h1>
        <p className="text-xs text-vs-mute">Use the same account as Mirai Evaluation.</p>
        {mode === 'signup' && (
          <div><label className="label">Full name</label><input className="input" value={fullName} onChange={e => setFullName(e.target.value)} required /></div>
        )}
        <div><label className="label">Email</label><input className="input" type="email" value={email} onChange={e => setEmail(e.target.value)} required /></div>
        <div><label className="label">Password</label><input className="input" type="password" value={password} onChange={e => setPassword(e.target.value)} required minLength={6} /></div>
        {msg && <p className="text-sm text-amber-300">{msg}</p>}
        <button className="btn w-full" disabled={busy}>{busy ? '…' : mode === 'signin' ? 'Sign in' : 'Create account'}</button>
        <button type="button" className="text-xs text-vs-accent" onClick={() => { setMode(mode === 'signin' ? 'signup' : 'signin'); setMsg(null) }}>
          {mode === 'signin' ? 'No account yet? Sign up' : 'Have an account? Sign in'}
        </button>
      </form>
    </div>
  )
}
