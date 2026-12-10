import { render, screen, fireEvent, act } from '@testing-library/react';
import { vi } from 'vitest';
import App from './App';

beforeEach(() => {
    window.localStorage.clear();
});

const startTest = (versionRegex = /klasična/i) => {
    fireEvent.click(screen.getByRole('button', { name: /sabiranje/i }));
    fireEvent.click(screen.getByRole('button', { name: versionRegex }));
};

// Run the 3-2-1 countdown to the end so the first problem appears. Each
// tick re-arms the next timer after a render, so advance in several
// act-wrapped steps.
const finishCountdown = async () => {
    for (let i = 0; i < 5; i++) {
        await act(async () => { vi.advanceTimersByTime(800); });
    }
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

test('shows the bug-report contact in the footer', () => {
    const { container } = render(<App />);
    expect(screen.getByText(/prijavite grešku/i)).toBeInTheDocument();
    expect(
        container.querySelector('a[href="mailto:mita.cokic@gmail.com"]')
    ).toBeInTheDocument();
});

test('hides the setup panel during the test and shows the equation row', () => {
    const { container } = render(<App />);
    expect(container.querySelector('.task-type-selector')).not.toBeNull();
    startTest();
    expect(container.querySelector('.task-type-selector')).toBeNull();
    expect(container.querySelector('h1')).toBeNull();
    expect(container.querySelector('.equation')).not.toBeNull();
});

test('counts down before the first problem appears', async () => {
    vi.useFakeTimers();
    const { container } = render(<App />);
    startTest();

    expect(container.querySelector('.countdown').textContent).toBe('3');
    await act(async () => { vi.advanceTimersByTime(700); });
    expect(container.querySelector('.countdown').textContent).toBe('2');
    await finishCountdown();

    expect(container.querySelector('.countdown')).toBeNull();
    expect(container.querySelector('.equation-text').textContent).not.toBe('');
    vi.useRealTimers();
});

test('starts the classic test without the animation canvas', async () => {
    vi.useFakeTimers();
    const { container } = render(<App />);
    startTest();
    expect(screen.getByText(/zadatak 1 od 10/i)).toBeInTheDocument();
    expect(container.querySelector('canvas.answer-animation')).toBeNull();
    vi.useRealTimers();
});

test('starts the space version with the animation canvas', async () => {
    vi.useFakeTimers();
    const { container } = render(<App />);
    startTest(/svemirska/i);
    expect(screen.getByText(/zadatak 1 od 10/i)).toBeInTheDocument();
    expect(container.querySelector('canvas.answer-animation')).not.toBeNull();
    vi.useRealTimers();
});

test('submit key is disabled until an answer is typed on the keypad', async () => {
    vi.useFakeTimers();
    const { container } = render(<App />);
    startTest();
    await finishCountdown();

    const submit = screen.getByRole('button', { name: /potvrdi odgovor/i });
    expect(submit).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: '5' }));
    expect(container.querySelector('.answer-display').textContent).toBe('5');
    expect(submit).toBeEnabled();

    fireEvent.click(screen.getByRole('button', { name: /obriši poslednju cifru/i }));
    expect(container.querySelector('.answer-display').textContent).toBe('');
    expect(submit).toBeDisabled();
    vi.useRealTimers();
});

test('submitting an answer advances to the next task', async () => {
    vi.useFakeTimers();
    render(<App />);
    startTest();
    await finishCountdown();

    fireEvent.click(screen.getByRole('button', { name: '5' }));
    fireEvent.click(screen.getByRole('button', { name: /potvrdi odgovor/i }));

    expect(screen.getByText(/zadatak 2 od 10/i)).toBeInTheDocument();
    vi.useRealTimers();
});
