import { Link } from 'one'

export default function Home() {
  return (
    <main className="screen">
      <h1 data-testid="title">Hello world, from One</h1>
      <Link href="/test">Go to Test</Link>
      <Link href="/tabs">Tabs demo</Link>
      <Link href="/native" data-testid="native-link">
        Native module demo
      </Link>
    </main>
  )
}
