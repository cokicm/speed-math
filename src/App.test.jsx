import { render, screen, fireEvent } from '@testing-library/react';
import App from './App';

beforeEach(() => {
    window.localStorage.clear();
});

test('renders the app title', () => {
    render(<App />);
    const titleElement = screen.getByText(/brza matematika/i);
    expect(titleElement).toBeInTheDocument();
});

test('shows the start button before the test begins', () => {
    render(<App />);
    expect(screen.getByRole('button', { name: /započni/i })).toBeInTheDocument();
});

test('requires selecting a user before starting', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /započni/i }));
    expect(screen.getByText(/izaberite korisnika/i)).toBeInTheDocument();
});

test('starts the test after selecting user and operation', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Milan' }));
    fireEvent.click(screen.getByRole('button', { name: /sabiranje/i }));
    fireEvent.click(screen.getByRole('button', { name: /započni/i }));
    expect(screen.getByRole('button', { name: /potvrdi/i })).toBeInTheDocument();
    expect(screen.getByText(/zadatak 1 od 10/i)).toBeInTheDocument();
});

test('submit button is disabled until an answer is typed', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Milan' }));
    fireEvent.click(screen.getByRole('button', { name: /sabiranje/i }));
    fireEvent.click(screen.getByRole('button', { name: /započni/i }));

    const submit = screen.getByRole('button', { name: /potvrdi/i });
    expect(submit).toBeDisabled();

    fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '5' } });
    expect(submit).toBeEnabled();
});

test('shows the answer animation canvas during the test', () => {
  const { container } = render(<App />);
  fireEvent.click(screen.getByRole('button', { name: 'Milan' }));
  fireEvent.click(screen.getByRole('button', { name: /sabiranje/i }));
  fireEvent.click(screen.getByRole('button', { name: /započni/i }));
  expect(container.querySelector('canvas.answer-animation')).toBeInTheDocument();
});

test('submitting an answer advances to the next task', () => {
    const { container } = render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Milan' }));
    fireEvent.click(screen.getByRole('button', { name: /sabiranje/i }));
    fireEvent.click(screen.getByRole('button', { name: /započni/i }));

    fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '5' } });
    fireEvent.submit(container.querySelector('form'));

    expect(screen.getByText(/zadatak 2 od 10/i)).toBeInTheDocument();
});
