import { useEffect, useState } from 'react'
import { Device } from '../features/native/device'

// native/AppNative holds the Swift module and native/Device.kt the Kotlin one.
// `one build` compiles each into its app; features/native picks the platform's.
export default function NativeDemo() {
  const [info, setInfo] = useState<Record<string, string>>()

  useEffect(() => {
    void Device.info().then(setInfo)
  }, [])

  return (
    <main className="screen">
      <h1 data-testid="native-title">
        {info ? `Hello from ${info.language}` : 'Calling the native module…'}
      </h1>
      {info ? (
        <p>
          {info.model} · {info.system}
        </p>
      ) : null}
    </main>
  )
}
