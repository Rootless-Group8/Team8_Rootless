import { useState } from "react";
import { signInWithEmailAndPassword } from "firebase/auth";
import { auth } from "../firebase/config";
import { getAuthErrorMessage } from "./authErrors";
import { Navigate, useNavigate } from "react-router-dom";
import { useAuth } from "./useAuth";
import TextInput from "../components/TextInput";
import Button from "../components/Button";

export default function LoginPage() {
  const [form, setForm] = useState({ email: "", password: "" });
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const navigate = useNavigate();
  const { user, loading } = useAuth();

  function updateField(name, value) {
    setForm((prev) => ({ ...prev, [name]: value }));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");

    if (!form.email.trim() || !form.password) {
      setError("Invalid email or password.");
      return;
    }

    setSubmitting(true);
    try {
      // Firebase Authentication checks the credentials and, on success,
      // persists the session in the browser automatically — no manual
      // token/cookie handling needed on our end.
      await signInWithEmailAndPassword(auth, form.email.trim().toLowerCase(), form.password);

      // Login succeeded — redirect to dashboard/home.
      navigate("/dashboard");
    } catch (err) {
      // Collapses "no such user" and "wrong password" into one generic
      // message — see authErrors.js.
      setError(getAuthErrorMessage(err, "login"));
    } finally {
      setSubmitting(false);
    }
  }

  // Same reasoning as RegistrationPage: don't show the login form to
  // someone who's already signed in.
  if (loading) return <p className="loading-message">Loading...</p>;
  if (user) return <Navigate to="/dashboard" replace />;

  return (
    <div className="login-page">
      <h1>Log in</h1>

      {error && (
        <p role="alert" className="error-message">
          {error}
        </p>
      )}

      <form onSubmit={handleSubmit} noValidate>
        <TextInput
          label="Email"
          type="email"
          value={form.email}
          onChange={(v) => updateField("email", v)}
          autoComplete="email"
        />

        <TextInput
          label="Password"
          type="password"
          value={form.password}
          onChange={(v) => updateField("password", v)}
          autoComplete="current-password"
        />

        <Button
          type="submit"
          label={submitting ? "Logging in..." : "Log in"}
          disabled={submitting}
        />
      </form>
    </div>
  );
}
