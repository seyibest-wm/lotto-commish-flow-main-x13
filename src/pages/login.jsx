// src/pages/login.jsx
import { useState } from "react";

export default function Login({ onSuccess }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = (e) => {
    e.preventDefault();               // IMPORTANT: prevent page reload
    setLoading(true);

    // --- mock auth ----
    // In real life, call your API here. If success:
    localStorage.setItem("auth", "1");
    onSuccess?.();                    // tell App.jsx we’re logged in
  };

  return (
    <div className="min-h-screen grid place-items-center bg-slate-50">
      <div className="w-[92vw] max-w-md rounded-2xl bg-white p-8 shadow-xl">
        <h1 className="text-3xl font-semibold text-slate-900 text-center">Log in to your account</h1>
        <p className="mt-2 text-slate-600 text-center">
          Welcome back! Please enter your details.
        </p>

        <form onSubmit={handleSubmit} className="mt-8 space-y-5">
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Enter your email</label>
            <input
              type="email"
              value={email}
              onChange={(e)=>setEmail(e.target.value)}
              className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm shadow-sm 
             focus:border-blue-600 focus:outline-none placeholder-slate-400"
              placeholder="you@example.com"
              required
            />
          </div>
          

          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Password</label>
            <input
              type="password"
              value={password}
              onChange={(e)=>setPassword(e.target.value)}
              className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm shadow-sm 
             focus:border-blue-600 focus:outline-none placeholder-slate-400"
              placeholder="••••••••"
              required
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-2xl bg-gradient-to-r from-blue-600 to-teal-500 px-6 py-3 text-sm font-semibold text-white shadow hover:opacity-95 active:scale-[.99]"
          >
            {loading ? "Signing in..." : "Sign In"}
          </button>
        </form>

        <div className="mt-6 grid gap-3">
          <button
            type="button"
            onClick={() => { localStorage.setItem("auth", "1"); onSuccess?.(); }}
            className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50"
          >
            <span className="inline-flex items-center gap-2">
              <GoogleIcon className="h-5 w-5" />
              Sign in with Google (mock)
            </span>
          </button>

          <div className="text-center text-sm text-slate-600">
            Don’t have an account? <span className="text-blue-600 font-medium">Sign up</span>
            <span className="mx-2">·</span>
            <span className="text-blue-600 font-medium">Forgot password</span>
          </div>
        </div>
      </div>
    </div>
  );
}

function GoogleIcon(props) {
  return (
    <svg viewBox="0 0 533.5 544.3" className={props.className}>
      <path fill="#4285F4" d="M533.5 278.4c0-18.6-1.7-36.5-4.9-53.8H272v101.9h147c-6.3 34-25 62.8-53.3 81.9v67h86.2c50.4-46.4 81.6-114.8 81.6-197z"/>
      <path fill="#34A853" d="M272 544.3c72.9 0 134.1-24.2 178.8-65.9l-86.2-67c-24 16.1-54.8 25.6-92.6 25.6-71 0-131.2-47.9-152.7-112.2H29.6v70.4C74.1 486.6 167.7 544.3 272 544.3z"/>
      <path fill="#FBBC05" d="M119.3 324.8C113.8 308.7 110.7 291 110.7 272s3.1-36.7 8.6-52.8v-70.4H29.6C11.3 178.8 0 224.3 0 272s11.3 93.2 29.6 123.2l89.7-70.4z"/>
      <path fill="#EA4335" d="M272 107.7c39.8 0 75.6 13.7 103.7 40.7l77.8-77.8C406.1 26.6 344.9 0 272 0 167.7 0 74.1 57.7 29.6 148.8l89.7 70.4C140.8 155.6 201 107.7 272 107.7z"/>
    </svg>
  );
}
