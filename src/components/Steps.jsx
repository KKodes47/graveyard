const STEPS = ['Add links', 'See the pile', 'Decide']

export default function Steps({ current }) {
  return (
    <ol className="steps" aria-label="How this works">
      {STEPS.map((label, i) => {
        const n = i + 1
        const state = n < current ? 'done' : n === current ? 'now' : ''
        return (
          <li key={label} className={state}>
            <span className="steps-n">{n}</span>
            {label}
          </li>
        )
      })}
    </ol>
  )
}
