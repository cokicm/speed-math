import React, { useState, useRef, useEffect } from 'react';
import ReactConfetti from 'react-confetti';
import { Range } from "react-range";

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
                    min={1}
                    max={10}
                    values={rangeValues}
                    onChange={onRangeChange}
                    renderTrack={({ props, children }) => (
                        <div {...props} className="range-track">
                            <div
                                className="range-track-highlight"
                                style={{
                                    left: `${((rangeValues[0] - 1) / 9) * 100}%`,
                                    width: `${((rangeValues[1] - rangeValues[0]) / 9) * 100}%`,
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

    const users = ["Milan", "Anđelija", "Tata"]; // Replace with dynamic data if needed
    const [selectedUser, setSelectedUser] = useState('');

    const [userExamRecords, setExamRecords] = useState({});

    const completeExam = (timeTaken, finalIncorrectAnswers) => {
        const newRecord = {
            timeTaken,
            incorrectAnswers: finalIncorrectAnswers,
        };

        setExamRecords(prevRecords => ({
            ...prevRecords,
            [selectedUser]: [...(prevRecords[selectedUser] || []), newRecord],
        }));
    };

    // Function to start the exercise
    const startExercise = () => {
        if (Object.values(selectedOperations).every(op => !op)) {
            setFeedback('Izaberite jednu ili više operacija.');
            return;
        }
        setFeedback(''); // Don't leak messages from the previous test into the new one
        setIsStarted(true);
        setTaskCount(0);
        usedProblemsRef.current = new Set(); // Fresh problem pool for the new test
        setCurrentProblem(generateProblem());
        setStartTime(new Date()); // Record the start time
    };

    // Function to submit the answer
    const submitAnswer = () => {
        evaluateAnswer();
    };

    const restartTest = () => {
        setIncorrectAnswers([]);
        startExercise();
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

        let maxNumber = rangeValues[1];

        let problemString;
        let attempts = 0;
        const MAX_ATTEMPTS = 1000; // Hard cap so the uniqueness retry loop can never run forever

        do {
            switch (randomOperation) {
                case '+':
                    operand1 = Math.floor(Math.random() * maxNumber + 1);
                    operand2 = Math.floor(Math.random() * maxNumber + 1);
                    break;
                case '-':
                    operand1 = Math.floor(Math.random() * maxNumber + 1);
                    operand2 = Math.floor(Math.random() * (operand1 - 1) + 1);
                    break;
                case '*':
                    operand1 = Math.floor(Math.random() * (maxNumber - 1)) + 2;
                    operand2 = Math.floor(Math.random() * (maxNumber - 1)) + 2;
                    break;
                case '/':
                    operand2 = Math.floor(Math.random() * (maxNumber - 1)) + 2;
                    operand1 = operand2 * Math.floor(Math.random() * (maxNumber - 1) + 2);
                    break;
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

        if (!isCorrect) {
            setFeedback(`Netačno. Tačan odgovor je ${correctAnswer}.`);
            setIncorrectAnswers(updatedIncorrectAnswers);
        }

        if (taskCount < 9) {
            setCurrentProblem(generateProblem()); // Generate a new problem
        }
        setUserAnswer(''); // Reset answer input

        if (taskCount === 9) {
            const elapsed = Math.floor((new Date() - startTime) / 1000);
            setElapsedTime(elapsed);
            completeExam(elapsed, updatedIncorrectAnswers);
        }

        setTaskCount(taskCount + 1);
    };

    // Use keydown, not the deprecated keypress: Android Chrome's virtual
    // keyboards often don't fire keypress for Enter, so the answer could not
    // be submitted from the keyboard on mobile.
    const handleKeyDown = (event) => {
        if (event.key === 'Enter') {
            submitAnswer();
        }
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

    return (
        <div className="math-tasks">
            <h1>Brza matematika</h1>

            <TaskTypeSelector
                selectedOperations={selectedOperations}
                onOperationChange={handleOperationChange}
                rangeValues={rangeValues}
                onRangeChange={setRangeValues}
            />

            {isStarted ? (
                <>
                    {taskCount < 10 && (
                        <div>
                            <div className="math-problem">
                                <h2>{currentProblem}</h2>
                            </div>

                            <input
                                type="number"
                                className="answer-input"
                                value={userAnswer}
                                onChange={handleInputChange}
                                onKeyDown={handleKeyDown}
                                ref={inputRef}
                            />
                        </div>
                    )}

                    <button onClick={taskCount === 10 ? restartTest : submitAnswer}>
                        {taskCount === 10 ? 'Ponovi' : 'Potvrdi'}
                    </button>

                    {taskCount === 10 && (
                        <div>
                            <h3>Test je završen.</h3>
                        </div>
                    )}

                    {taskCount === 10 && (
                        <IncorrectAnswers incorrectAnswers={incorrectAnswers} duration={elapsedTime} />
                    )}

                    <div className="progress-bar">
                        <div className="progress" style={{ width: `${(taskCount / 10) * 100}%` }}></div>
                    </div>

                    {showConfetti && <ReactConfetti recycle={false} />}
                </>
            ) : (
                <button onClick={startExercise}>Započni</button>
            )}
            <div className="feedback">
                <p>{feedback}</p>
            </div>
        </div>
    );
}

export default MathTasks;