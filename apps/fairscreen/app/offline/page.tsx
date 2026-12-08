export default function Offline() {
  return (
    <main className="shell">
      <div className="mark">
        Fair<span>Screen</span>
      </div>
      <h1>You are offline</h1>
      <p>Saved results are still on this device. A new test run needs a connection.</p>
      <a className="button" href="/">
        Try again
      </a>
    </main>
  );
}
