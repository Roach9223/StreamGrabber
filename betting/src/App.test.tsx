import { render, screen } from '@testing-library/react'
import App from './App'
import { copy } from './copy'

test('shows the page title', () => {
  render(<App />)
  expect(screen.getByRole('heading', { name: copy.title })).toBeInTheDocument()
})
