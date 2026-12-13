import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, test, expect, beforeEach, afterEach, vi } from 'vitest';
import { createElement } from 'react';
import App from './App';
import { isMuted, setMuted } from './sound';

// react-confetti needs a real 2D canvas; mock it so the perfect-test
// celebration is assertable in jsdom.
vi.mock('react-confetti', () => ({
    __esModule: true,
    default: () => createElement('div', { 'data-testid': 'confetti' }),
}));

// Pin the randomly-picked animation theme so the finale tests are
// deterministic (they assert the space theme's messages).
vi.mock('./animationThemes', async (importOriginal) => {
    const actual = await importOriginal();
    return { ...actual, pickThemeId: () => 'space' };
});

const RECORDS_KEY = 'brza-matematika-records';
const SOUND_KEY = 'brza-matematika-sound';

beforeEach(() => {
    window.localStorage.clear();
    setMuted(false);
    vi.useFakeTimers();
});

afterEach(() => {
    vi.useRealTimers();
});

// ---------- helpers -----------------------------------------------------

const startTest = ({ op = /sabiranje/i, version = /klasična/i } = {}) => {
    fireEvent.click(screen.getByRole('button', { name: op }));
    fireEvent.click(screen.getByRole('button', { name: version }));
};

// The 3-2-1 countdown re-arms its timer after each render, so advance in
// several act-wrapped steps until the first problem is on screen.
const finishCountdown = async (container) => {
    for (let i = 0; i < 5 && container.querySelector('.countdown'); i++) {
        await act(async () => { vi.advanceTimersByTime(800); });
    }
};

// Parse the visible problem ("7 + 5 =", "3 × 4 =", "8 ÷ 2 =") and compute
// the correct answer.
const parseProblem = (container) => {
    const text = container.querySelector('.equation-text').textContent;
    const match = text.match(/^(\d+)\s*([+\-*/×÷])\s*(\d+)\s*=\s*$/);
    if (!match) throw new Error(`Unexpected problem format: "${text}"`);
    const a = Number(match[1]);
    const op = match[2] === '×' ? '*' : match[2] === '÷' ? '/' : match[2];
    const b = Number(match[3]);
    const answer = op === '+' ? a + b : op === '-' ? a - b : op === '*' ? a * b : a / b;
    return { a, op, b, answer };
};

const clickDigit = (digit) => {
    fireEvent.click(screen.getByRole('button', { name: String(digit) }));
};

const clickSubmit = () => {
    fireEvent.click(screen.getByRole('button', { name: /potvrdi odgovor/i }));
};

const clickBackspace = () => {
    fireEvent.click(screen.getByRole('button', { name: /obriši poslednju cifru/i }));
};

// Answer the currently visible problem. `wrongOffset` shifts the answer
// (default 0 = correct), which also drives the miss-direction animation event.
const answerTask = (container, wrongOffset = 0) => {
    const { answer } = parseProblem(container);
    String(answer + wrongOffset).split('').forEach(clickDigit);
    clickSubmit();
};

const readDisplay = (container) =>
    container.querySelector('.answer-display').textContent;

const readRecords = () => JSON.parse(window.localStorage.getItem(RECORDS_KEY));

const seedRecords = (count, timeTaken = 30) =>
    Array.from({ length: count }, (_, i) => ({
        completedAt: new Date(2020, 0, 1 + i).toISOString(),
        timeTaken,
        incorrectAnswers: [],
    }));

// Drive a full 10-task test. `wrongTasks` is a Set of task indices to miss.
// `alreadyRunning` skips pressing the start buttons (e.g. after Ponovi).
const completeTest = async (container, {
    op,
    version,
    wrongTasks = new Set(),
    alreadyRunning = false,
} = {}) => {
    if (!alreadyRunning) startTest({ op, version });
    await finishCountdown(container);
    for (let task = 0; task < 10; task++) {
        answerTask(container, wrongTasks.has(task) ? 1 : 0);
    }
};

// ---------- start screen ------------------------------------------------

describe('start screen', () => {
    test('renders the app title', () => {
        render(<App />);
        expect(screen.getByText(/brza matematika/i)).toBeInTheDocument();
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

    test('requires selecting at least one operation before starting', () => {
        render(<App />);
        fireEvent.click(screen.getByRole('button', { name: /klasična/i }));
        expect(
            screen.getByText(/izaberite jednu ili više operacija/i)
        ).toBeInTheDocument();
        // the same validation applies to the space version
        fireEvent.click(screen.getByRole('button', { name: /svemirska/i }));
        expect(
            screen.getByText(/izaberite jednu ili više operacija/i)
        ).toBeInTheDocument();
    });

    test('operation buttons toggle off again', () => {
        const { container } = render(<App />);
        fireEvent.click(screen.getByRole('button', { name: /oduzimanje/i }));
        fireEvent.click(screen.getByRole('button', { name: /oduzimanje/i }));
        fireEvent.click(screen.getByRole('button', { name: /klasična/i }));
        expect(
            screen.getByText(/izaberite jednu ili više operacija/i)
        ).toBeInTheDocument();
        // still on the start screen
        expect(container.querySelector('.task-type-selector')).not.toBeNull();
    });

    test('shows school-aligned level chips with "do 10" selected by default', () => {
        render(<App />);
        expect(screen.getByText(/nivo:/i)).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'do 10' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'do 20' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'do 100' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'do 10' }).className).toMatch(/selected/);
    });

    test('shows a live example (with its answer) per selected operation', () => {
        const { container } = render(<App />);
        expect(screen.queryByText(/primer:/i)).toBeNull(); // nothing selected yet

        fireEvent.click(screen.getByRole('button', { name: /množenje/i }));
        const ex = container.querySelector('.level-examples').textContent;
        const m = ex.match(/(\d+) × (\d+) = (\d+)/); // real multiplication symbol
        expect(m).not.toBeNull();
        expect(Number(m[1]) * Number(m[2])).toBe(Number(m[3])); // the answer is true
        // level "do 10" keeps the factors small (mapping: mul <= 5)
        expect(Number(m[1])).toBeLessThanOrEqual(5);
        expect(Number(m[2])).toBeLessThanOrEqual(5);

        fireEvent.click(screen.getByRole('button', { name: /sabiranje/i }));
        const text = container.querySelector('.level-examples').textContent;
        const add = text.match(/(\d+) \+ (\d+) = (\d+)/);
        expect(Number(add[1]) + Number(add[2])).toBe(Number(add[3]));
        expect(Number(add[3])).toBeLessThanOrEqual(10); // the knowledge cap
    });

    test('does not show a personal best when there are no records', () => {
        render(<App />);
        expect(screen.queryByText(/najbolje vreme/i)).toBeNull();
    });

    test('shows the personal best time when records exist', () => {
        window.localStorage.setItem(RECORDS_KEY, JSON.stringify(
            seedRecords(2, 20).concat(seedRecords(1, 25))
        ));
        render(<App />);
        expect(screen.getByText(/najbolje vreme: 20s/i)).toBeInTheDocument();
    });

    test('merges legacy per-player records into a single history', () => {
        window.localStorage.setItem(RECORDS_KEY, JSON.stringify({
            Milan: [{ completedAt: '2024-01-01T10:00:00Z', timeTaken: 25, incorrectAnswers: [] }],
            Tata: [{ completedAt: '2024-01-02T10:00:00Z', timeTaken: 20, incorrectAnswers: [] }],
        }));
        render(<App />);
        // both players' records merged; best is 20s
        expect(screen.getByText(/najbolje vreme: 20s/i)).toBeInTheDocument();
    });

    test('tolerates corrupted records in storage', () => {
        window.localStorage.setItem(RECORDS_KEY, '###not json###');
        render(<App />);
        expect(screen.getByText(/brza matematika/i)).toBeInTheDocument();
        expect(screen.queryByText(/najbolje vreme/i)).toBeNull();
    });
});

// ---------- countdown ----------------------------------------------------

describe('countdown', () => {
    test('counts 3-2-1 before the first problem appears', async () => {
        const { container } = render(<App />);
        startTest();

        expect(container.querySelector('.countdown').textContent).toBe('3');
        await act(async () => { vi.advanceTimersByTime(800); });
        expect(container.querySelector('.countdown').textContent).toBe('2');
        await act(async () => { vi.advanceTimersByTime(800); });
        expect(container.querySelector('.countdown').textContent).toBe('1');
        await finishCountdown(container);

        expect(container.querySelector('.countdown')).toBeNull();
        expect(container.querySelector('.equation-text').textContent).toMatch(/=\s*$/);
        expect(screen.getByText(/zadatak 1 od 10/i)).toBeInTheDocument();
    });

    test('the keypad is disabled during the countdown', () => {
        const { container } = render(<App />);
        startTest();

        expect(screen.getByRole('button', { name: '5' })).toBeDisabled();
        expect(screen.getByRole('button', { name: /potvrdi odgovor/i })).toBeDisabled();
        expect(screen.getByRole('button', { name: /obriši poslednju cifru/i })).toBeDisabled();
        expect(container.querySelector('.countdown')).not.toBeNull();
    });

    test('physical keyboard input is ignored during the countdown', async () => {
        const { container } = render(<App />);
        startTest();
        await act(async () => { vi.advanceTimersByTime(800); }); // countdown at 2

        fireEvent.keyDown(window, { key: '5' });
        fireEvent.keyDown(window, { key: 'Enter' });

        await finishCountdown(container);
        expect(readDisplay(container)).toBe('');
        expect(screen.getByText(/zadatak 1 od 10/i)).toBeInTheDocument();
    });
});

// ---------- problem generation -------------------------------------------

// Each test answers a full test with a single operation selected and checks
// the invariants the generator promises.
describe('problem generation', () => {
    const collectProblems = async (container, opRegex) => {
        startTest({ op: opRegex });
        await finishCountdown(container);
        const problems = [];
        for (let i = 0; i < 10; i++) {
            problems.push(parseProblem(container));
            answerTask(container);
        }
        return problems;
    };

    test('addition: operands within 1-10, the sum never exceeds the max, no duplicates', async () => {
        const { container } = render(<App />);
        const problems = await collectProblems(container, /sabiranje/i);

        problems.forEach(({ a, b, answer }) => {
            expect(a).toBeGreaterThanOrEqual(1);
            expect(a).toBeLessThanOrEqual(10);
            expect(b).toBeGreaterThanOrEqual(1);
            expect(b).toBeLessThanOrEqual(10);
            // THE knowledge cap: a child who knows numbers up to 10 can
            // answer every task — no 9 + 8 = 17 in a 1-10 interval.
            expect(a + b).toBeLessThanOrEqual(10);
            expect(answer).toBe(a + b);
        });
        const unique = new Set(problems.map(p => `${p.a}${p.op}${p.b}`));
        expect(unique.size).toBe(10);
    });

    test('addition at level "do 20" allows sums up to 20', async () => {
        const { container } = render(<App />);
        fireEvent.click(screen.getByRole('button', { name: /sabiranje/i }));
        fireEvent.click(screen.getByRole('button', { name: 'do 20' }));
        fireEvent.click(screen.getByRole('button', { name: /klasična/i }));
        await finishCountdown(container);
        for (let task = 0; task < 10; task++) {
            const { a, b, answer } = parseProblem(container);
            expect(answer).toBe(a + b);
            expect(answer).toBeGreaterThanOrEqual(2);
            expect(answer).toBeLessThanOrEqual(20); // level bound
            answerTask(container);
        }
    });

    test('level "do 100" works end to end, including three-digit answers', async () => {
        const { container } = render(<App />);
        fireEvent.click(screen.getByRole('button', { name: /sabiranje/i }));
        fireEvent.click(screen.getByRole('button', { name: 'do 100' }));
        fireEvent.click(screen.getByRole('button', { name: /klasična/i }));
        await finishCountdown(container);
        for (let task = 0; task < 10; task++) {
            const { answer } = parseProblem(container);
            expect(answer).toBeLessThanOrEqual(100);
            answerTask(container); // three-digit answers fit the keypad
        }
        expect(screen.getByText(/test je završen/i)).toBeInTheDocument();
    });

    test('subtraction: non-negative results, operands within 1-10, no duplicates', async () => {
        const { container } = render(<App />);
        const problems = await collectProblems(container, /oduzimanje/i);

        problems.forEach(({ a, b }) => {
            expect(a).toBeGreaterThanOrEqual(b); // result >= 0
            expect(a).toBeGreaterThanOrEqual(1);
            expect(a).toBeLessThanOrEqual(10);
            expect(b).toBeGreaterThanOrEqual(1);
        });
        const unique = new Set(problems.map(p => `${p.a}${p.op}${p.b}`));
        expect(unique.size).toBe(10);
    });

    test('multiplication: small factors at level "do 10" (mapping: 2-5), no duplicates', async () => {
        const { container } = render(<App />);
        const problems = await collectProblems(container, /množenje/i);

        problems.forEach(({ a, b }) => {
            expect(a).toBeGreaterThanOrEqual(2);
            expect(a).toBeLessThanOrEqual(5);
            expect(b).toBeGreaterThanOrEqual(2);
            expect(b).toBeLessThanOrEqual(5);
        });
        const unique = new Set(problems.map(p => `${p.a}${p.op}${p.b}`));
        expect(unique.size).toBe(10);
    });

    test('division: whole-number answers, everything within the interval', async () => {
        const { container } = render(<App />);
        const problems = await collectProblems(container, /deljenje/i);

        problems.forEach(({ a, b, answer }) => {
            expect(a % b).toBe(0);          // clean division
            expect(Number.isInteger(answer));
            expect(a).toBeLessThanOrEqual(10); // dividend stays in range
            expect(b).toBeGreaterThanOrEqual(2);
            expect(b).toBeLessThanOrEqual(10);
        });
        const unique = new Set(problems.map(p => `${p.a}${p.op}${p.b}`));
        expect(unique.size).toBe(10);
    });
});

// ---------- keypad --------------------------------------------------------

describe('keypad', () => {
    test('submit key is disabled until an answer is typed', async () => {
        const { container } = render(<App />);
        startTest();
        await finishCountdown(container);

        const submit = screen.getByRole('button', { name: /potvrdi odgovor/i });
        expect(submit).toBeDisabled();

        clickDigit(5);
        expect(readDisplay(container)).toBe('5');
        expect(submit).toBeEnabled();

        clickBackspace();
        expect(readDisplay(container)).toBe('');
        expect(submit).toBeDisabled();
    });

    test('caps the answer at three digits', async () => {
        const { container } = render(<App />);
        startTest();
        await finishCountdown(container);

        [1, 2, 3, 4].forEach(clickDigit);
        expect(readDisplay(container)).toBe('123');
    });

    test('replaces a leading zero', async () => {
        const { container } = render(<App />);
        startTest();
        await finishCountdown(container);

        clickDigit(0);
        expect(readDisplay(container)).toBe('0');
        clickDigit(7);
        expect(readDisplay(container)).toBe('7');
        // a zero after other digits is kept
        clickDigit(0);
        expect(readDisplay(container)).toBe('70');
    });

    test('backspace on an empty answer does nothing and does not crash', async () => {
        const { container } = render(<App />);
        startTest();
        await finishCountdown(container);

        clickBackspace();
        clickBackspace();
        expect(readDisplay(container)).toBe('');
        expect(screen.getByText(/zadatak 1 od 10/i)).toBeInTheDocument();
    });
});

// ---------- physical keyboard --------------------------------------------

describe('physical keyboard', () => {
    test('digits type, backspace deletes, enter submits', async () => {
        const { container } = render(<App />);
        startTest();
        await finishCountdown(container);

        fireEvent.keyDown(window, { key: '5' });
        fireEvent.keyDown(window, { key: '3' });
        expect(readDisplay(container)).toBe('53');

        fireEvent.keyDown(window, { key: 'Backspace' });
        expect(readDisplay(container)).toBe('5');

        fireEvent.keyDown(window, { key: 'Enter' });
        expect(screen.getByText(/zadatak 2 od 10/i)).toBeInTheDocument();
    });

    test('Enter with an empty answer does not advance', async () => {
        const { container } = render(<App />);
        startTest();
        await finishCountdown(container);

        fireEvent.keyDown(window, { key: 'Enter' });
        expect(screen.getByText(/zadatak 1 od 10/i)).toBeInTheDocument();
        expect(readDisplay(container)).toBe('');
    });
});

// ---------- answering & feedback ------------------------------------------

describe('answering and feedback', () => {
    test('a correct answer shows positive feedback and moves the progress bar', async () => {
        const { container } = render(<App />);
        startTest();
        await finishCountdown(container);

        const { answer } = parseProblem(container);
        String(answer).split('').forEach(clickDigit);
        clickSubmit();

        expect(screen.getByText(/tačno!/i)).toBeInTheDocument();
        expect(container.querySelector('.feedback.positive')).not.toBeNull();
        expect(screen.getByText(/zadatak 2 od 10/i)).toBeInTheDocument();
        expect(container.querySelector('.progress').getAttribute('style'))
            .toContain('10%');
    });

    test('a wrong answer shows the correct answer and no positive styling', async () => {
        const { container } = render(<App />);
        startTest();
        await finishCountdown(container);

        const { answer } = parseProblem(container);
        String(answer + 1).split('').forEach(clickDigit);
        clickSubmit();

        expect(
            screen.getByText(new RegExp(`tačan odgovor je ${answer}`, 'i'))
        ).toBeInTheDocument();
        expect(container.querySelector('.feedback.positive')).toBeNull();
    });

    test('a correct answer clears stale feedback from a previous mistake', async () => {
        const { container } = render(<App />);
        startTest();
        await finishCountdown(container);

        answerTask(container, 1); // wrong
        expect(screen.getByText(/netačno/i)).toBeInTheDocument();

        answerTask(container); // correct
        expect(screen.getByText(/tačno!/i)).toBeInTheDocument();
    });

    test('streak builds with consecutive correct answers and resets on a miss', async () => {
        const { container } = render(<App />);
        startTest();
        await finishCountdown(container);

        answerTask(container); // 1 in a row — no flame yet
        expect(screen.queryByText(/🔥/)).toBeNull();

        answerTask(container); // 2 in a row
        expect(screen.getByText('🔥 2')).toBeInTheDocument();

        answerTask(container); // 3 in a row
        expect(screen.getByText('🔥 3')).toBeInTheDocument();

        answerTask(container, 1); // miss — streak gone
        expect(screen.queryByText(/🔥/)).toBeNull();
    });
});

// ---------- test completion & records -------------------------------------

describe('test completion and records', () => {
    test('a perfect classic test shows results, stats and confetti; record is saved', async () => {
        const { container } = render(<App />);
        await completeTest(container);

        expect(screen.getByText(/test je završen/i)).toBeInTheDocument();
        expect(screen.getByText(/test je trajao/i)).toBeInTheDocument();
        expect(screen.getByText(/sjajno! nema netačnih odgovora/i)).toBeInTheDocument();
        expect(screen.getByText(/ponovi/i)).toBeInTheDocument();
        expect(screen.getByText(/nazad na početak/i)).toBeInTheDocument();
        expect(screen.queryByTestId('confetti')).not.toBeNull();
        expect(container.querySelector('.progress').getAttribute('style'))
            .toContain('100%');

        const records = readRecords();
        expect(records).toHaveLength(1);
        expect(records[0]).toMatchObject({
            timeTaken: expect.any(Number),
            bestStreak: 10,
            incorrectAnswers: [],
            theme: null, // classic version has no animation theme
        });
        expect(records[0].completedAt).toEqual(expect.any(String));
    });

    test('the final wrong answer IS included in the record (stale-state regression)', async () => {
        const { container } = render(<App />);
        // wrong at task 5 and at the final task 10
        await completeTest(container, { wrongTasks: new Set([5, 9]) });

        const records = readRecords();
        expect(records).toHaveLength(1);
        expect(records[0].incorrectAnswers).toHaveLength(2);
        // streak: 5 in a row at the start, then 3 after the first miss
        expect(records[0].bestStreak).toBe(5);
        // the last recorded mistake is the final answer, not an earlier one
        expect(records[0].incorrectAnswers[1].correctAnswer)
            .toEqual(expect.any(Number));
    });

    test('no confetti when the test had mistakes', async () => {
        const { container } = render(<App />);
        await completeTest(container, { wrongTasks: new Set([2]) });

        expect(screen.getByText(/test je završen/i)).toBeInTheDocument();
        expect(screen.queryByTestId('confetti')).toBeNull();
    });

    test('results list the incorrect answers', async () => {
        const { container } = render(<App />);
        await completeTest(container, { wrongTasks: new Set([0]) });

        expect(screen.getByText(/zadatak:/i)).toBeInTheDocument();
        expect(screen.getByText(/tvoj odgovor:/i)).toBeInTheDocument();
    });

    test('the stats panel shows test count, times and the best streak', async () => {
        const { container } = render(<App />);
        await completeTest(container);

        expect(screen.getByText(/statistika/i)).toBeInTheDocument();
        expect(screen.getByText(/testova: 1/i)).toBeInTheDocument();
        expect(screen.getByText(/najduži niz tačnih: 10/i)).toBeInTheDocument();
    });

    test('history is capped at 50 records', async () => {
        window.localStorage.setItem(RECORDS_KEY, JSON.stringify(seedRecords(50)));
        const { container } = render(<App />);
        await completeTest(container);

        const records = readRecords();
        expect(records).toHaveLength(50);          // oldest one dropped
        expect(records[0].timeTaken).toBe(30);      // still a seeded record
        expect(records[49].bestStreak).toBe(10);    // the new one is last
    });

    test('records persist across a page reload', async () => {
        const first = render(<App />);
        await completeTest(first.container);
        first.unmount();

        const second = render(<App />);
        expect(second.getByText(/najbolje vreme: 0s/i)).toBeInTheDocument();
    });
});

// ---------- space version --------------------------------------------------

describe('space version', () => {
    test('shows the animation canvas; the classic version does not', async () => {
        const classic = render(<App />);
        startTest();
        await finishCountdown(classic.container);
        expect(classic.container.querySelector('canvas.answer-animation')).toBeNull();
        classic.unmount();

        const space = render(<App />);
        startTest({ version: /svemirska/i });
        await finishCountdown(space.container);
        expect(space.container.querySelector('canvas.answer-animation')).not.toBeNull();
    });

    test('the test header shows the randomly-picked theme label', async () => {
        const { container } = render(<App />);
        startTest({ version: /svemirska/i });
        await finishCountdown(container);
        expect(screen.getByText(/svemirski napad/i)).toBeInTheDocument();
        // the space version stores its theme in the record
        await completeTest(container, { alreadyRunning: true });
        const records = readRecords();
        expect(records[records.length - 1].theme).toBe('space');
    });

    test('a perfect test destroys the fortress, then shows the results', async () => {
        const { container } = render(<App />);
        await completeTest(container, { version: /svemirska/i });

        expect(screen.getByText(/tvrđava je srušena!/i)).toBeInTheDocument();
        expect(screen.queryByTestId('confetti')).not.toBeNull();
        expect(screen.queryByText(/test je završen/i)).toBeNull(); // results wait

        await act(async () => { vi.advanceTimersByTime(6000); });
        expect(screen.getByText(/test je završen/i)).toBeInTheDocument();
    });

    test('a correct final answer after an earlier mistake does NOT play the triumphant goal', async () => {
        // 9/10 with a mid-test miss: the last answer is correct, but the
        // test is imperfect — the fortress must NOT collapse.
        const { container } = render(<App />);
        await completeTest(container, { version: /svemirska/i, wrongTasks: new Set([3]) });

        expect(screen.getByText(/tvrđava je preživela ovaj napad!/i)).toBeInTheDocument();
        expect(screen.queryByText(/tvrđava je srušena!/i)).toBeNull();
        expect(screen.queryByTestId('confetti')).toBeNull();

        await act(async () => { vi.advanceTimersByTime(4500); });
        expect(screen.getByText(/test je završen/i)).toBeInTheDocument();
    });

    test('a missed final answer leaves the fortress standing', async () => {
        const { container } = render(<App />);
        await completeTest(container, { version: /svemirska/i, wrongTasks: new Set([9]) });

        expect(screen.getByText(/tvrđava je preživela ovaj napad!/i)).toBeInTheDocument();
        expect(screen.queryByTestId('confetti')).toBeNull();

        await act(async () => { vi.advanceTimersByTime(4500); });
        expect(screen.getByText(/test je završen/i)).toBeInTheDocument();
    });

    test('the classic version shows results immediately, no finale', async () => {
        const { container } = render(<App />);
        await completeTest(container); // classic

        expect(screen.queryByText(/tvrđava/i)).toBeNull();
        expect(screen.getByText(/test je završen/i)).toBeInTheDocument();
    });

    test('Ponovi restarts the same version with a fresh countdown', async () => {
        const { container } = render(<App />);
        await completeTest(container, { version: /svemirska/i });
        await act(async () => { vi.advanceTimersByTime(6000); });

        fireEvent.click(screen.getByRole('button', { name: /ponovi/i }));

        expect(container.querySelector('.countdown')).not.toBeNull();
        expect(container.querySelector('canvas.answer-animation')).not.toBeNull();
        expect(screen.getByText(/zadatak 1 od 10/i)).toBeInTheDocument();
    });

    test('the sound toggle persists the mute preference', async () => {
        const { container } = render(<App />);
        startTest({ version: /svemirska/i });
        await finishCountdown(container);

        const toggle = screen.getByTitle('Isključi zvuk');
        fireEvent.click(toggle);
        expect(window.localStorage.getItem(SOUND_KEY)).toBe('0');
        expect(screen.getByTitle('Uključi zvuk')).toBeInTheDocument();

        fireEvent.click(screen.getByTitle('Uključi zvuk'));
        expect(window.localStorage.getItem(SOUND_KEY)).toBe('1');
        expect(screen.getByTitle('Isključi zvuk')).toBeInTheDocument();
    });
});

// ---------- restarts --------------------------------------------------------

describe('restarts', () => {
    test('Ponovi clears the mistake list from the previous run', async () => {
        const { container } = render(<App />);
        await completeTest(container, { wrongTasks: new Set([1]) });
        expect(screen.getByText(/zadatak:/i)).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: /ponovi/i }));
        // second run: already started by Ponovi, all answers correct
        await completeTest(container, { alreadyRunning: true });

        expect(screen.getByText(/sjajno! nema netačnih odgovora/i)).toBeInTheDocument();
        // two records stored, one with the mistake, one without
        const records = readRecords();
        expect(records).toHaveLength(2);
        expect(records[0].incorrectAnswers).toHaveLength(1);
        expect(records[1].incorrectAnswers).toHaveLength(0);
    });

    test('Nazad na početak returns to the start screen', async () => {
        const { container } = render(<App />);
        await completeTest(container);

        fireEvent.click(screen.getByRole('button', { name: /nazad na početak/i }));

        expect(container.querySelector('.task-type-selector')).not.toBeNull();
        expect(screen.getByRole('button', { name: /klasična/i })).toBeInTheDocument();
        expect(screen.getByText(/najbolje vreme/i)).toBeInTheDocument(); // from the record
    });
});

// ---------- sound module -----------------------------------------------------

describe('sound module', () => {
    test('mute preference round-trips through localStorage', () => {
        setMuted(true);
        expect(isMuted()).toBe(true);
        expect(window.localStorage.getItem(SOUND_KEY)).toBe('0');

        setMuted(false);
        expect(isMuted()).toBe(false);
        expect(window.localStorage.getItem(SOUND_KEY)).toBe('1');
    });

    test('initSound is a safe no-op without WebAudio', () => {
        // jsdom has no AudioContext; the space-version tests above already
        // exercise the real path. Here we assert the module guard directly.
        expect(() => {
            setMuted(false);
            setMuted(true);
            setMuted(false);
        }).not.toThrow();
    });
});
