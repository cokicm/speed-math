import { render, screen, fireEvent } from '@testing-library/react';
import App from './App';

beforeEach(() => {
    window.localStorage.clear();
});

const startTest = (versionRegex = /klasična/i) => {
    fireEvent.click(screen.getByRole('button', { name: 'Milan' }));
    fireEvent.click(screen.getByRole('button', { name: /sabiranje/i }));
    fireEvent.click(screen.getByRole('button', { name: versionRegex }));
};

test('renders the app title', () => {
    render(<App />);
    const titleElement = screen.getByText(/brza matematika/i);
    expect(titleElement).toBeInTheDocument();
});

test('offers both the classic and the space version', () => {
    render(<App />);
    expect(screen.getByRole('button', { name: /klasična/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /svemirska/i })).toBeInTheDocument();
});

test('requires selecting a user before starting', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /klasična/i }));
    expect(screen.getByText(/izaberite korisnika/i)).toBeInTheDocument();
});

test('hides the setup panel during the test and shows the equation row', () => {
  const { container } = render(<App />);
  expect(container.querySelector('.task-type-selector')).not.toBeNull();
  startTest();
  expect(container.querySelector('.task-type-selector')).toBeNull();
  expect(container.querySelector('h1')).toBeNull();
  expect(container.querySelector('.equation')).not.toBeNull();
});

test('starts the classic test without the animation canvas', () => {
    const { container } = render(<App />);
    startTest();
    expect(screen.getByRole('button', { name: /potvrdi/i })).toBeInTheDocument();
    expect(screen.getByText(/zadatak 1 od 10/i)).toBeInTheDocument();
    expect(container.querySelector('canvas.answer-animation')).toBeNull();
});

test('starts the space version with the animation canvas', () => {
    const { container } = render(<App />);
    startTest(/svemirska/i);
    expect(screen.getByRole('button', { name: /potvrdi/i })).toBeInTheDocument();
    expect(screen.getByText(/zadatak 1 od 10/i)).toBeInTheDocument();
    expect(container.querySelector('canvas.answer-animation')).not.toBeNull();
});

test('submit button is disabled until an answer is typed', () => {
    render(<App />);
    startTest();

    const submit = screen.getByRole('button', { name: /potvrdi/i });
    expect(submit).toBeDisabled();

    fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '5' } });
    expect(submit).toBeEnabled();
});

test('submitting an answer advances to the next task', () => {
    const { container } = render(<App />);
    startTest();

    fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '5' } });
    fireEvent.submit(container.querySelector('form'));

    expect(screen.getByText(/zadatak 2 od 10/i)).toBeInTheDocument();
});
