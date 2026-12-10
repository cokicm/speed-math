import React, { useState, useRef, useEffect } from 'react';
import ReactConfetti from 'react-confetti';
import { Range } from "react-range";
import UserMetricDisplay from './UserMetricDisplay';
import AnswerAnimation from './AnswerAnimation';
import { initSound, isMuted, setMuted } from './sound';

const USERS = ["Milan", "Anđelija", "Tata"]; // Replace with dynamic data if needed

// Slider bounds. Kept in one place so the Range props and the highlight
// geometry below can never drift apart.
const RANGE_MIN = 1;
const RANGE_MAX = 10;
const RANGE_SPAN = RANGE_MAX - RANGE_MIN;

const RECORDS_STORAGE_KEY = 'brza-matematika-records';
const MAX_STORED_RECORDS_PER_USER = 50;

// Load exam records from localStorage; fall back to an empty object when
// storage is unavailable (private mode, quota errors, corrupted JSON, ...).
const loadExamRecords = () => {
    try {
        const stored = window.localStorage.getItem(RECORDS_STORAGE_KEY);
        return stored ? JSON.parse(stored) : {};
    } catch (error) {
        return {};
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

    const [num1, setNum1] = useState(0);
    const [num2, setNum2] = useState(0);
    const [operation, setOperation] = useState('+');
    const [feedback, setFeedback] = useState('');

    const inputRef = useRef(null);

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

    const [selectedUser, setSelectedUser] = useState('');

    const [userExamRecords, setExamRecords] = useState(loadExamRecords);

    // Persist exam records so they survive a page reload
    useEffect(() => {
        try {
            window.localStorage.setItem(RECORDS_STORAGE_KEY, JSON.stringify(userExamRecords));
        } catch (error) {
            // Storage full or unavailable — records stay in memory for this session
        }
    }, [userExamRecords]);

    const completeExam = (timeTaken, finalIncorrectAnswers) => {
        const newRecord = {
            completedAt: new Date().toISOString(),
            timeTaken,
            incorrectAnswers: finalIncorrectAnswers,
        };

        setExamRecords(prevRecords => ({
            ...prevRecords,
            [selectedUser]: [...(prevRecords[selectedUser] || []), newRecord]
                .slice(-MAX_STORED_RECORDS_PER_USER),
        }));
    };

    // Function to start the exercise. `advanced` starts the space version
    // (spaceship vs fortress, with sound); otherwise the classic original.
    const startExercise = (advanced = false) => {
        if (!selectedUser) {
            setFeedback('Izaberite korisnika.');
            return;
        }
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
        usedProblemsRef.current = new Set(); // Fresh problem pool for the new test
        setCurrentProblem(generateProblem());
        setStartTime(new Date()); // Record the start time
        try { window.scrollTo(0, 0); } catch (error) { /* non-fatal */ }
    };

    const toggleSound = () => {
        const nextMuted = !soundMuted;
        setSoundMuted(nextMuted);
        setMuted(nextMuted);
    };

    // A real <form> lets the mobile keyboard's action key ("Go" via
    // enterKeyHint) submit the answer natively, and gives the submit button
    // a disabled state until an answer is typed.
    const handleSubmit = (event) => {
        event.preventDefault(); // a native submit would reload the page
        evaluateAnswer();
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
    };

    // Function to handle input change
    const handleInputChange = (event) => {
        setUserAnswer(event.target.value);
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
                case '+':
                    operand1 = rand(minNumber, maxNumber);
                    operand2 = rand(minNumber, maxNumber);
                    break;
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

        if (taskCount < 9) {
            setCurrentProblem(generateProblem()); // Generate a new problem
        }
        setUserAnswer(''); // Reset answer input

        if (finalTask) {
            const elapsed = Math.floor((new Date() - startTime) / 1000);
            setElapsedTime(elapsed);
            completeExam(elapsed, updatedIncorrectAnswers);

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

    useEffect(() => {
        if (isStarted && taskCount < 10 && inputRef.current) {
            inputRef.current.focus();
        }
    }, [isStarted, taskCount]);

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

                    {!isStarted && (
                        <div className="user-selector">
                            <p>Ko rešava test?</p>
                            <div className="user-buttons">
                                {USERS.map(user => (
                                    <button
                                        key={user}
                                        className={`user-button ${selectedUser === user ? 'selected' : ''}`}
                                        onClick={() => setSelectedUser(user)}
                                    >
                                        {user}
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}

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
                        <form onSubmit={handleSubmit}>
                            {/* Compact top bar: keeps everything essential
                                above the on-screen keyboard */}
                            <div className="test-top">
                                <span className="test-title">Brza matematika</span>
                                <span className="task-counter">Zadatak {taskCount + 1} od 10</span>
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

                            {/* Worksheet-style equation row: the problem and the
                                answer field share one line, so the keyboard can
                                never separate the task from the input */}
                            <div className="equation">
                                <span className="equation-text">{currentProblem}</span>
                                <input
                                    type="number"
                                    className="answer-input"
                                    value={userAnswer}
                                    onChange={handleInputChange}
                                    ref={inputRef}
                                    enterKeyHint="go"
                                    autoComplete="off"
                                    aria-label="Odgovor"
                                />
                            </div>

                            <button type="submit" disabled={userAnswer.trim() === ''}>
                                Potvrdi
                            </button>

                            {/* Feedback sits right under the input so it stays
                                visible above the on-screen keyboard */}
                            <div className={`feedback ${feedbackPositive ? 'positive' : ''}`} role="status" aria-live="polite">
                                <p>{feedback}</p>
                            </div>
                        </form>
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

                            <UserMetricDisplay user={selectedUser} records={userExamRecords[selectedUser]} />
                        </>
                    )}

                    <div className="progress-bar">
                        <div className="progress" style={{ width: `${(taskCount / 10) * 100}%` }}></div>
                    </div>

                    {showConfetti && <ReactConfetti recycle={false} />}
                </>
            ) : (
                <>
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
        </div>
    );
}

export default MathTasks;