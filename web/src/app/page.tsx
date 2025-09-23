export default function Home() {
  return (
    <main className="flex flex-col items-center justify-center h-screen">
      <img src="/logo.png" alt="PlainJisho" className="w-32 h-32 object-contain" />
      <h1 className="text-4xl font-bold">PlainJisho</h1>
      <p className="text-gray-600 mt-2">All-in-one Japanese Dictionary</p>
    </main>
  )
}