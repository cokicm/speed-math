import React, { useState, useRef, useEffect, useMemo } from 'react';
import ReactConfetti from 'react-confetti';
import UserMetricDisplay from './UserMetricDisplay';
import AnswerAnimation from './AnswerAnimation';
import { THEMES, pickThemeId } from './animationThemes';
import { initSound, isMuted, setMuted } from './sound';

// School-aligned levels — the same language parents and teachers use
// ("brojevi do 10 / do 20 / do 100"). The mapping is the single source of
// truth for what each level means per operation:
//   - Sabiranje/Oduzimanje: ALL numbers in the task — including the result —
//     stay within the level, so a child at that school level can answer
//     every task.
//   - Množenje: the factors stay small enough for the level (a product can
//     exceed it — that is inherent to learning the times table).
//   - Deljenje: the dividend stays within the level.
const LEVELS = [
    { label: 'do 10', plus: 10, minus: 10, mul: 5, div: 10 },
    { label: 'do 20', plus: 20, minus: 20, mul: 10, div: 20 },
    { label: 'do 100', plus: 100, minus: 100, mul: 10, div: 100 },
];

const OPERATION_SYMBOLS = {
    '+': '+',
    '-': '-',
    '*': '×',
    '/': '÷',
};

const rand = (lo, hi) => lo + Math.floor(Math.random() * (hi - lo + 1));

// Pure operand generation per operation, bounded by the level config.
// Shared by the real problem generator and the start-screen example
// preview so they can never drift apart.
const pickOperands = (op, cfg) => {
    switch (op) {
        case '+': {
            // Pick the sum first so it never exceeds the level bound.
            const sum = rand(2, cfg.plus);
            const a = rand(1, sum - 1);
            return [a, sum - a];
        }
        case '-': {
            // Subtract the smaller from the larger: non-negative result,
            // everything within the level.
            const x = rand(1, cfg.minus);
            const y = rand(1, cfg.minus);
            return [Math.max(x, y), Math.min(x, y)];
        }
        case '*':
            // Factors >= 2 so the tasks stay interesting.
            return [rand(2, cfg.mul), rand(2, cfg.mul)];
        case '/': {
            // Dividend: a multiple of the divisor that stays within the level.
            const b = rand(2, cfg.div);
            const qMax = Math.floor(cfg.div / b);
            const q = rand(Math.max(1, Math.min(2, qMax)), qMax);
            return [b * q, b];
        }
        default:
            return [0, 0];
    }
};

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
// so React unmounts and remounts the whole subtree on each state change.
function TaskTypeSelector({ selectedOperations, onOperationChange, level, onLevelChange, examples }) {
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

            <div className="level-selector">
                <span className="level-label">Nivo:</span>
                {LEVELS.map((lvl, index) => (
                    <button
                        key={lvl.label}
                        className={`level-button ${level === index ? 'selected' : ''}`}
                        onClick={() => onLevelChange(index)}
                    >
                        {lvl.label}
                    </button>
                ))}
            </div>

            {examples && (
                <p className="level-examples">
                    Primer: {examples}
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

    // Space version (themed answer animation) vs classic version.
    const [advancedMode, setAdvancedMode] = useState(false);
    const [themeId, setThemeId] = useState('space'); // animation theme per test
    const [damage, setDamage] = useState(0);       // correct answers this test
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

    const [levelIndex, setLevelIndex] = useState(0); // school level, indexes LEVELS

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
            theme: advancedMode ? themeId : null,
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
        if (advanced) setThemeId(pickThemeId()); // a random theme per test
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

    // Live preview on the start screen: one true sample problem (with its
    // answer) per selected operation, so the parent sees exactly what the
    // child will get at the chosen level. Regenerated only when the
    // operations or the level change, not on every render.
    const exampleProblems = useMemo(() => {
        const ops = Object.keys(selectedOperations).filter(op => selectedOperations[op]);
        if (ops.length === 0) return null;
        const cfg = LEVELS[levelIndex];
        return ops.map(op => {
            const [a, b] = pickOperands(op, cfg);
            const answer = op === '+' ? a + b : op === '-' ? a - b : op === '*' ? a * b : a / b;
            return `${a} ${OPERATION_SYMBOLS[op]} ${b} = ${answer}`;
        }).join('   ·   ');
    }, [selectedOperations, levelIndex]);

    // Function to generate a random math problem
    const generateProblem = () => {
        const availableOperations = Object.keys(selectedOperations).filter(op => selectedOperations[op]);
        const randomOperation = availableOperations[Math.floor(Math.random() * availableOperations.length)];
        const cfg = LEVELS[levelIndex];

        let operand1 = 0;
        let operand2 = 0;
        let problemString;
        let attempts = 0;
        const MAX_ATTEMPTS = 1000; // Hard cap so the uniqueness retry loop can never run forever

        do {
            [operand1, operand2] = pickOperands(randomOperation, cfg);
            problemString = `${operand1} ${randomOperation} ${operand2}`;
            attempts++;
        } while (usedProblemsRef.current.has(problemString) && attempts < MAX_ATTEMPTS);
        // If the pool of unique problems is exhausted we fall through and allow
        // a repeat instead of spinning forever (which froze the tab).

        usedProblemsRef.current.add(problemString);

        setNum1(operand1);
        setNum2(operand2);
        setOperation(randomOperation);

        // Display with proper math symbols (× and ÷) for the children
        return `${operand1} ${OPERATION_SYMBOLS[randomOperation]} ${operand2} =`;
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
        // The triumphant goal fires only on a GENUINELY perfect test — the
        // final answer completes 10/10. Otherwise the test is over and the
        // theme plays its failure finale (the rocket trips over) or simply
        // shows the unfinished scene.
        const perfect = isCorrect && preDamage === 9;
        setAnswerAnimation({
            correct: isCorrect,
            diff: Number(userAnswer) - correctAnswer,
            id: Date.now(),
            final: finalTask && perfect,
            failed: finalTask && !perfect,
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
                    perfect ? 5500 : (typeof THEMES[themeId].playFail === 'function' ? 5200 : 3500)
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
                        level={levelIndex}
                        onLevelChange={setLevelIndex}
                        examples={exampleProblems}
                    />
                </>
            )}

            {isStarted ? (
                <>
                    {taskCount < 10 ? (
                        <div>
                            <div className="test-top">
                                <span className="test-title">
                                    {advancedMode ? THEMES[themeId].label : 'Brza matematika'}
                                </span>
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
                                <AnswerAnimation
                                    event={answerAnimation}
                                    damage={damage}
                                    themeId={themeId}
                                />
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
                            <AnswerAnimation
                                event={answerAnimation}
                                damage={damage}
                                themeId={themeId}
                            />
                            <p className="finale-message">
                                {damage >= 10
                                    ? THEMES[themeId].goalMsg
                                    : THEMES[themeId].surviveMsg}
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