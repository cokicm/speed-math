import React, { useState, useRef, useEffect } from 'react';
import ReactConfetti from 'react-confetti';
import { Range } from "react-range";
import UserMetricDisplay from './UserMetricDisplay';
import AnswerAnimation from './AnswerAnimation';
import { initSound, isMuted, setMuted } from './sound';

// Slider bounds. Kept in one place so the Range props and the highlight
// geometry below can never drift apart. The max doubles as the knowledge
// cap: for +/- it bounds the RESULT (a child who has learned numbers up to
// the max can answer every task), for ×/÷ it bounds the numbers appearing
// in the task. It reaches 20 so sums beyond 10 stay available as the child
// grows.
const RANGE_MIN = 1;
const RANGE_MAX = 20;
const RANGE_SPAN = RANGE_MAX - RANGE_MIN;

const RECORDS_STORAGE_KEY = 'brza-matematika-records';
const MAX_STORED_RECORDS = 50;

// Load exam records from localStorage; fall back to an empty list when
// storage is unavailable (private mode, quota errors, corrupted JSON, ...).
// Older versions grouped records by player name — merge those into one list.
const loadExamRecords = () => {
    try {
        const stored = window.localStorage.getItem(RECORDS_STORAGE_KEY);
        if (!stored) return [];
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed)) return parsed;
        if (parsed && typeof parsed === 'object') {
            return Object.values(parsed)
                .flat()
                .filter(Boolean)
                .sort((a, b) => new Date(a.completedAt) - new Date(b.completedAt))
                .slice(-MAX_STORED_RECORDS);
        }
        return [];
    } catch (error) {
        return [];
    }
};

const OPERATION_LABELS = {
    '+': 'Sabiranje',
    '-': 'Oduzimanje',
    '*': 'Množenje',
    '/': 'Deljenje',
};

// TaskTypeSelector and IncorrectAnswers must live OUTSIDE MathTasks: components
// defined inside another component get a new function identity on every render,
// so React unmounts and remounts the whole subtree on each state change. While
// dragging the range slider on a touchscreen, every onChange re-render tears
// down the DOM mid-gesture, which makes the slider lock up on Android Chrome.
function TaskTypeSelector({ selectedOperations, onOperationChange, rangeValues, onRangeChange }) {
    return (
        <div className="task-type-selector">
            {['+', '-', '*', '/'].map(op => (
                <button
                    key={op}
                    className={`task-type-button ${selectedOperations[op] ? 'selected' : ''}`}
                    onClick={() => onOperationChange(op)}
                >
                    {OPERATION_LABELS[op]}
                </button>
            ))}
            <label className="range-label">
                Interval brojeva: {rangeValues[0]} - {rangeValues[1]}
            </label>

            <div className="range-container">
                <Range
                    step={1}
                    min={RANGE_MIN}
                    max={RANGE_MAX}
                    values={rangeValues}
                    onChange={onRangeChange}
                    renderTrack={({ props, children }) => (
                        <div {...props} className="range-track">
                            <div
                                className="range-track-highlight"
                                style={{
                                    left: `${((rangeValues[0] - RANGE_MIN) / RANGE_SPAN) * 100}%`,
                                    width: `${((rangeValues[1] - rangeValues[0]) / RANGE_SPAN) * 100}%`,
                                }}
                            />
                            {children}
                        </div>
                    )}
                    renderThumb={({ props, index }) => (
                        <div {...props} className="range-thumb">
                            {rangeValues[index]}
                        </div>
                    )}
                />
            </div>

            {selectedOperations['+'] && (
                <p className="range-hint">
                    Sabiranje: zbir ne prelazi {rangeValues[1]}
                </p>
            )}
        </div>
    );
}

function IncorrectAnswers({ incorrectAnswers, duration }) {
    return (
        <div>
            {incorrectAnswers.length === 0 ? (
                <p>Sjajno! Nema netačnih odgovora. 🎉</p>
            ) : (
                incorrectAnswers.map((item, index) => (
                    <p key={index}>
                        Zadatak: {item.problem}, tvoj odgovor: {item.userAnswer}, tačan odgovor: {item.correctAnswer}
                    </p>
                ))
            )}
            <p>Test je trajao: {duration} sekundi</p>
        </div>
    );
}

// Big in-app numeric keypad: children never fight the tiny on-screen system
// keyboard — it never opens at all — and every key is a large touch target.
function Keypad({ onDigit, onBackspace, onSubmit, disabled, canSubmit }) {
    return (
        <div className="keypad" role="group" aria-label="Tastatura za unos odgovora">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
                <button
                    key={digit}
                    type="button"
                    className="keypad-key"
                    onClick={() => onDigit(digit)}
                    disabled={disabled}
                >
                    {digit}
                </button>
            ))}
            <button
                type="button"
                className="keypad-key keypad-back"
                onClick={onBackspace}
                disabled={disabled}
                aria-label="Obriši poslednju cifru"
            >
                ⌫
            </button>
            <button
                type="button"
                className="keypad-key"
                onClick={() => onDigit('0')}
                disabled={disabled}
            >
                0
            </button>
            <button
                type="button"
                className="keypad-key keypad-submit"
                onClick={onSubmit}
                disabled={disabled || !canSubmit}
                aria-label="Potvrdi odgovor"
            >
                ✓
            </button>
        </div>
    );
}

function MathTasks() {
    // State variables
    const [currentProblem, setCurrentProblem] = useState('');
    const [userAnswer, setUserAnswer] = useState('');
    const [isStarted, setIsStarted] = useState(false);
    const [feedbackPositive, setFeedbackPositive] = useState(false);
    const [answerAnimation, setAnswerAnimation] = useState(null);

    // Space version (spaceship bombs the fortress) vs classic version.
    const [advancedMode, setAdvancedMode] = useState(false);
    const [damage, setDamage] = useState(0);       // fortress hits this test
    const [showFinale, setShowFinale] = useState(false); // hold the last animation
    const [soundMuted, setSoundMuted] = useState(isMuted);
    const finaleTimerRef = useRef(null);

    const [countdown, setCountdown] = useState(null); // 3-2-1 before the test
    const [streak, setStreak] = useState(0);          // consecutive correct answers
    const bestStreakRef = useRef(0);                 // longest streak this test

    const [num1, setNum1] = useState(0);
    const [num2, setNum2] = useState(0);
    const [operation, setOperation] = useState('+');
    const [feedback, setFeedback] = useState('');

    const [startTime, setStartTime] = useState(null);
    const [elapsedTime, setElapsedTime] = useState(null);
    const [taskCount, setTaskCount] = useState(0);

    const [incorrectAnswers, setIncorrectAnswers] = useState([]);
    // Used problems are tracked in a ref (not state): generateProblem() must read
    // the pool synchronously, and resetting it via setState would still leave a
    // stale set visible to the very next generateProblem() call.
    const usedProblemsRef = useRef(new Set());

    const [showConfetti, setShowConfetti] = useState(false);

    const [selectedOperations, setSelectedOperations] = useState({
        '+': false,
        '-': false,
        '*': false,
        '/': false,
    });

    const [rangeValues, setRangeValues] = useState([1, 10]);

    const [examRecords, setExamRecords] = useState(loadExamRecords);

    // Persist exam records so they survive a page reload
    useEffect(() => {
        try {
            window.localStorage.setItem(RECORDS_STORAGE_KEY, JSON.stringify(examRecords));
        } catch (error) {
            // Storage full or unavailable — records stay in memory for this session
        }
    }, [examRecords]);

    const completeExam = (timeTaken, finalIncorrectAnswers, bestStreak) => {
        const newRecord = {
            completedAt: new Date().toISOString(),
            timeTaken,
            incorrectAnswers: finalIncorrectAnswers,
            bestStreak,
        };

        setExamRecords(prevRecords => [...prevRecords, newRecord].slice(-MAX_STORED_RECORDS));
    };

    // Function to start the exercise. `advanced` starts the space version
    // (spaceship vs fortress, with sound); otherwise the classic original.
    const startExercise = (advanced = false) => {
        if (Object.values(selectedOperations).every(op => !op)) {
            setFeedback('Izaberite jednu ili više operacija.');
            return;
        }
        setFeedback(''); // Don't leak messages from the previous test into the new one
        setFeedbackPositive(false);
        setAnswerAnimation(null); // don't replay the last answer's animation
        setAdvancedMode(advanced);
        setDamage(0);
        setShowFinale(false);
        if (finaleTimerRef.current) {
            clearTimeout(finaleTimerRef.current);
            finaleTimerRef.current = null;
        }
        if (advanced) initSound(); // user gesture: allowed to start audio
        setIsStarted(true);
        setTaskCount(0);
        setUserAnswer('');
        setStreak(0);
        bestStreakRef.current = 0;
        usedProblemsRef.current = new Set(); // Fresh problem pool for the new test
        setCountdown(3); // the problem and the timer start when the countdown ends
        try { window.scrollTo(0, 0); } catch (error) { /* non-fatal */ }
    };

    const toggleSound = () => {
        const nextMuted = !soundMuted;
        setSoundMuted(nextMuted);
        setMuted(nextMuted);
    };

    const restartTest = () => {
        setIncorrectAnswers([]);
        startExercise(advancedMode); // repeat the same version
    };

    // Return to the start screen (change player / operations) without
    // reloading the page.
    const backToStart = () => {
        setIsStarted(false);
        setTaskCount(0);
        setFeedback('');
        setFeedbackPositive(false);
        setAnswerAnimation(null);
        setDamage(0);
        setStreak(0);
    };

    // Keypad input: digits append (max 3, answers can't exceed 100 with the
    // 1-10 range), a leading zero is replaced, backspace deletes the last digit.
    const handleDigit = (digit) => {
        setUserAnswer(prev => (prev === '0' ? digit : prev.length >= 3 ? prev : prev + digit));
    };

    const handleBackspace = () => {
        setUserAnswer(prev => prev.slice(0, -1));
    };

    // Function to generate a random math problem
    const generateProblem = () => {
        const availableOperations = Object.keys(selectedOperations).filter(op => selectedOperations[op]);
        const randomOperation = availableOperations[Math.floor(Math.random() * availableOperations.length)];

        let operand1 = 0;
        let operand2 = 0;

        const minNumber = rangeValues[0];
        const maxNumber = rangeValues[1];
        const rand = (lo, hi) => lo + Math.floor(Math.random() * (hi - lo + 1));

        let problemString;
        let attempts = 0;
        const MAX_ATTEMPTS = 1000; // Hard cap so the uniqueness retry loop can never run forever

        do {
            switch (randomOperation) {
                case '+': {
                    // Sum-capped addition: the result never exceeds the interval
                    // max — a child who has learned numbers up to the max can
                    // always answer (no more 9 + 8 = 17 for a 1-10 interval).
                    // If the interval is too narrow for two operands >= min
                    // (2*min > max), the knowledge cap wins and smaller operands
                    // are allowed — an easy sum beats an impossible task.
                    const sumLo = 2 * minNumber <= maxNumber ? 2 * minNumber : 2;
                    const sum = rand(sumLo, maxNumber);
                    const opLo = sum - minNumber >= minNumber ? minNumber : 1;
                    operand1 = rand(opLo, sum - opLo);
                    operand2 = sum - operand1;
                    break;
                }
                case '-': {
                    // Both operands inside the selected interval; subtract the
                    // smaller from the larger so the result stays non-negative.
                    const a = rand(minNumber, maxNumber);
                    const b = rand(minNumber, maxNumber);
                    operand1 = Math.max(a, b);
                    operand2 = Math.min(a, b);
                    break;
                }
                case '*': {
                    // Keep operands >= 2 so tasks stay interesting, but never
                    // outside the selected interval.
                    const lower = Math.min(Math.max(2, minNumber), maxNumber);
                    operand1 = rand(lower, maxNumber);
                    operand2 = rand(lower, maxNumber);
                    break;
                }
                case '/': {
                    // Divisor inside the interval; the dividend is a multiple of
                    // it that also stays inside the interval (previously the
                    // dividend could reach max * max, e.g. 100 for a 1-10 range).
                    const lower = Math.min(Math.max(2, minNumber), maxNumber);
                    operand2 = rand(lower, maxNumber);
                    const qMax = Math.floor(maxNumber / operand2);
                    const qMin = Math.max(1, Math.min(2, qMax));
                    operand1 = operand2 * rand(qMin, qMax);
                    break;
                }
                default:
                    break;
            }
            problemString = `${operand1} ${randomOperation} ${operand2}`;
            attempts++;
        } while (usedProblemsRef.current.has(problemString) && attempts < MAX_ATTEMPTS);
        // If the pool of unique problems is exhausted we fall through and allow
        // a repeat instead of spinning forever (which froze the tab).

        usedProblemsRef.current.add(problemString);

        setNum1(operand1);
        setNum2(operand2);
        setOperation(randomOperation);

        return `${operand1} ${randomOperation} ${operand2} =`;
    };

    const evaluateAnswer = () => {
        if (countdown !== null) return; // still counting down
        // Check if the answer is not empty and is a number
        if (userAnswer.trim() === '' || isNaN(userAnswer)) {
            setFeedback('Unesite validan broj.');
            setFeedbackPositive(false);
            return; // Exit the function to prevent further processing
        }

        let correctAnswer = 0;
        switch (operation) {
            case '+':
                correctAnswer = num1 + num2;
                break;
            case '-':
                correctAnswer = num1 - num2;
                break;
            case '*':
                correctAnswer = num1 * num2;
                break;
            case '/':
                correctAnswer = num1 / num2;
                break;
            default:
                break;
        }

        // Compare with Number(), not parseInt(): validation above already uses
        // isNaN() (Number semantics), and a number input accepts exponent
        // notation — parseInt('1e2') is 1, so the answer '1e2' for 100 would be
        // graded wrong.
        const isCorrect = Number(userAnswer) === correctAnswer;

        // Build the updated list here instead of after setIncorrectAnswers:
        // completeExam() runs in this same event handler and would otherwise
        // read the stale state and miss the final wrong answer in its record.
        const updatedIncorrectAnswers = isCorrect
            ? incorrectAnswers
            : [...incorrectAnswers, {
                problem: `${num1} ${operation} ${num2}`,
                userAnswer,
                correctAnswer
            }];

        setFeedback(isCorrect
            ? 'Tačno!'
            : `Netačno. Tačan odgovor je ${correctAnswer}.`);
        setFeedbackPositive(isCorrect);

        if (!isCorrect) {
            setIncorrectAnswers(updatedIncorrectAnswers);
            // Brief haptic buzz on devices that support it (Android Chrome);
            // iOS Safari silently ignores vibrate().
            if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
                try { navigator.vibrate(60); } catch (error) { /* non-fatal */ }
            }
        }

        // Procedural reward animation (space version): correct = direct hit
        // that damages the fortress; wrong = a miss whose direction and size
        // mirror the error (too big overshoots, too small falls short).
        const preDamage = damage;
        const finalTask = taskCount === 9;
        setAnswerAnimation({
            correct: isCorrect,
            diff: Number(userAnswer) - correctAnswer,
            id: Date.now(),
            final: finalTask && isCorrect,
            preDamage,
        });
        if (isCorrect) setDamage(preDamage + 1);

        // Streak of consecutive correct answers
        if (isCorrect) {
            const nextStreak = streak + 1;
            setStreak(nextStreak);
            bestStreakRef.current = Math.max(bestStreakRef.current, nextStreak);
        } else {
            setStreak(0);
        }

        if (taskCount < 9) {
            setCurrentProblem(generateProblem()); // Generate a new problem
        }
        setUserAnswer(''); // Reset answer input

        if (finalTask) {
            const elapsed = Math.floor((new Date() - startTime) / 1000);
            setElapsedTime(elapsed);
            completeExam(elapsed, updatedIncorrectAnswers, bestStreakRef.current);

            if (advancedMode) {
                // Hold the last bombing run (and the collapse on a perfect
                // test) before showing the results.
                setShowFinale(true);
                if (finaleTimerRef.current) clearTimeout(finaleTimerRef.current);
                finaleTimerRef.current = setTimeout(
                    () => setShowFinale(false),
                    isCorrect ? 4500 : 2600
                );
            }
        }

        setTaskCount(taskCount + 1);
    };

    const handleOperationChange = (op) => {
        setSelectedOperations(prev => ({
            ...prev,
            [op]: !prev[op],
        }));
    };

    // 3-2-1 countdown: the problem and the timer only start when it finishes,
    // so nobody loses seconds while still picking the phone up.
    useEffect(() => {
        if (countdown === null) return;
        if (countdown === 0) {
            setCountdown(null);
            setCurrentProblem(generateProblem());
            setStartTime(new Date());
            return;
        }
        const timer = setTimeout(() => setCountdown(c => c - 1), 700);
        return () => clearTimeout(timer);
    }, [countdown]);

    // Physical keyboard support (desktop): digits type, Backspace deletes,
    // Enter submits. preventDefault keeps a focused button from also firing
    // and Backspace from navigating back.
    useEffect(() => {
        if (!isStarted || taskCount >= 10 || countdown !== null) return;

        const onKeyDown = (event) => {
            if (/^[0-9]$/.test(event.key)) {
                setUserAnswer(prev =>
                    prev === '0' ? event.key : prev.length >= 3 ? prev : prev + event.key);
            } else if (event.key === 'Backspace') {
                event.preventDefault();
                setUserAnswer(prev => prev.slice(0, -1));
            } else if (event.key === 'Enter') {
                event.preventDefault();
                if (userAnswer !== '') evaluateAnswer();
            }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    });

    // Never leave a pending finale timer behind
    useEffect(() => () => {
        if (finaleTimerRef.current) clearTimeout(finaleTimerRef.current);
    }, []);

    useEffect(() => {
        if (incorrectAnswers.length === 0 && taskCount === 10) {
            setShowConfetti(true);
        } else {
            setShowConfetti(false);
        }
    }, [incorrectAnswers, taskCount]);

    useEffect(() => {
        if (taskCount === 10) {
            setFeedback('');
        }
    }, [taskCount]); // Runs when taskCount changes

    // During a test (and the space-version finale) the setup UI is hidden so
    // the essential controls fit above the on-screen keyboard.
    const inTest = isStarted && (taskCount < 10 || showFinale);

    return (
        <div className="math-tasks">
            {!inTest && (
                <>
                    <h1>Brza matematika</h1>

                    <TaskTypeSelector
                        selectedOperations={selectedOperations}
                        onOperationChange={handleOperationChange}
                        rangeValues={rangeValues}
                        onRangeChange={setRangeValues}
                    />
                </>
            )}

            {isStarted ? (
                <>
                    {taskCount < 10 ? (
                        <div>
                            <div className="test-top">
                                <span className="test-title">Brza matematika</span>
                                <span className="task-counter">Zadatak {taskCount + 1} od 10</span>
                                {streak >= 2 && (
                                    <span className="streak" title="Niz tačnih odgovora">
                                        🔥 {streak}
                                    </span>
                                )}
                                {advancedMode && (
                                    <button
                                        type="button"
                                        className="sound-toggle"
                                        onClick={toggleSound}
                                        title={soundMuted ? 'Uključi zvuk' : 'Isključi zvuk'}
                                    >
                                        {soundMuted ? '🔇' : '🔊'}
                                    </button>
                                )}
                            </div>

                            {advancedMode && (
                                <AnswerAnimation event={answerAnimation} damage={damage} />
                            )}

                            {/* Worksheet-style equation row. The answer is
                                typed on the big in-app keypad below, so the
                                system keyboard never appears at all. */}
                            <div className="equation">
                                {countdown !== null ? (
                                    <span className="countdown">{countdown}</span>
                                ) : (
                                    <>
                                        <span className="equation-text">{currentProblem}</span>
                                        <span className="answer-display" aria-label="Vaš odgovor">
                                            {userAnswer}
                                        </span>
                                    </>
                                )}
                            </div>

                            <Keypad
                                disabled={countdown !== null}
                                canSubmit={userAnswer !== ''}
                                onDigit={handleDigit}
                                onBackspace={handleBackspace}
                                onSubmit={evaluateAnswer}
                            />

                            <div className={`feedback ${feedbackPositive ? 'positive' : ''}`} role="status" aria-live="polite">
                                <p>{feedback}</p>
                            </div>
                        </div>
                    ) : showFinale ? (
                        <div className="finale">
                            {/* A fresh AnswerAnimation instance replays the
                                last event: the collapse on a perfect test. */}
                            <AnswerAnimation event={answerAnimation} damage={damage} />
                            <p className="finale-message">
                                {damage >= 10
                                    ? 'Tvrđava je srušena! 🎉'
                                    : 'Tvrđava je preživela ovaj napad! 🏰'}
                            </p>
                        </div>
                    ) : (
                        <>
                            <div className="results-buttons">
                                <button onClick={restartTest}>Ponovi</button>
                                <button onClick={backToStart}>Nazad na početak</button>
                            </div>

                            <div>
                                <h3>Test je završen.</h3>
                            </div>

                            <IncorrectAnswers incorrectAnswers={incorrectAnswers} duration={elapsedTime} />

                            <UserMetricDisplay records={examRecords} />
                        </>
                    )}

                    <div className="progress-bar">
                        <div className="progress" style={{ width: `${(taskCount / 10) * 100}%` }}></div>
                    </div>

                    {showConfetti && <ReactConfetti recycle={false} />}
                </>
            ) : (
                <>
                    {examRecords.length > 0 && (
                        <p className="best-time">
                            🥇 Najbolje vreme: {Math.min(...examRecords.map((r) => r.timeTaken))}s
                        </p>
                    )}
                    <div className="start-buttons">
                        <button onClick={() => startExercise(false)}>
                            Započni — klasična verzija
                        </button>
                        <button onClick={() => startExercise(true)}>
                            Započni — svemirska verzija 🚀
                        </button>
                    </div>
                    <button
                        type="button"
                        className="sound-toggle"
                        onClick={toggleSound}
                        title={soundMuted ? 'Uključi zvuk (svemirska verzija)' : 'Isključi zvuk (svemirska verzija)'}
                    >
                        {soundMuted ? '🔇' : '🔊'}
                    </button>
                    <div className="feedback" role="status" aria-live="polite">
                        <p>{feedback}</p>
                    </div>
                </>
            )}

            <footer className="bug-report">
                Prijavite grešku:{' '}
                <a href="mailto:mita.cokic@gmail.com">mita.cokic@gmail.com</a>
            </footer>
        </div>
    );
}

export default MathTasks;