import '../global.css'
import { Slot } from 'one'

export default function Layout() {
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>One</title>
        <meta name="description" content="A One app for web and native." />
        <link rel="icon" href="/favicon.svg" />
      </head>
      <body>
        <Slot />
      </body>
    </html>
  )
}
