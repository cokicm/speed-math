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
});
