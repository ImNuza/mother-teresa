export default function Offline() {
  return (
    <main className="shell">
      <div className="mark">
        Pay<span>Trail</span>
      </div>
      <h1>You are offline</h1>
      <p>Your saved records stay on this phone. Reading a new photo needs a connection.</p>
      <a className="button" href="/">
        Try again
      </a>
    </main>
  );
}
