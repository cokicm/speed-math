import { render, screen } from '@testing-library/react';
import App from './App';

test('renders the app title', () => {
  render(<App />);
  const titleElement = screen.getByText(/brza matematika/i);
  expect(titleElement).toBeInTheDocument();
});

test('shows the start button before the test begins', () => {
  render(<App />);
  expect(screen.getByRole('button', { name: /započni/i })).toBeInTheDocument();
});
