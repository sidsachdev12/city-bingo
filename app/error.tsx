'use client';

export default function ErrorPage({ reset }: { reset: () => void }) {
  return <main style={{ maxWidth: '40rem', margin: '5rem auto', padding: '1.5rem' }}>
    <h1>The game couldn’t load.</h1>
    <p>Check your connection and give it another try.</p>
    <button onClick={reset}>Try again</button>
  </main>;
}
