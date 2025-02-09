import React, { useState, useRef, useEffect } from 'react';
import ReactConfetti from 'react-confetti';
import { Range } from "react-range";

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
    const [endTime, setEndTime] = useState(null);
    const [elapsedTime, setElapsedTime] = useState(null);
    const [taskCount, setTaskCount] = useState(0);

    const [incorrectAnswers, setIncorrectAnswers] = useState([]);
    const [usedProblems, setUsedProblems] = useState(new Set()); // Track used problems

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

    const completeExam = () => {
        const newRecord = {
            timeTaken: elapsedTime,
            incorrectAnswers: incorrectAnswers,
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
        setIsStarted(true);
        setTaskCount(0);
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

        let minNumber = rangeValues[0]
        let maxNumber = rangeValues[1]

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
                    operand1 = operand2 * Math.floor(Math.random() * (maxNumber - 1)) + 2;
                    break;
                default:
                    break;
            }
            var problemString = `${operand1} ${randomOperation} ${operand2}`;
        } while (usedProblems.has(problemString)); // Ensure the problem is unique

        setUsedProblems(prev => new Set(prev).add(problemString)); // Add the problem to used problems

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

        if (parseInt(userAnswer) === correctAnswer) {
        } else {
            setFeedback(`Netačno. Tačan odgovor je ${correctAnswer}.`);
            setIncorrectAnswers([...incorrectAnswers, {
                problem: `${num1} ${operation} ${num2}`,
                userAnswer,
                correctAnswer
            }]);
        }

        setCurrentProblem(generateProblem()); // Generate a new problem
        setUserAnswer(''); // Reset answer input

        if (taskCount === 9) {
            const endTime = new Date();
            setEndTime(endTime);
            calculateElapsedTime(startTime, endTime);
            completeExam();
        }

        setTaskCount(taskCount + 1);
    };

    const calculateElapsedTime = (start, end) => {
        const elapsed = Math.floor((end - start) / 1000); // Convert to seconds
        setElapsedTime(elapsed);
    };

    const handleKeyPress = (event) => {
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
        if (isStarted && taskCount < 10) {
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

    const TaskTypeSelector = ({ selectedOperations, onOperationChange }) => (
        <div className="task-type-selector">
            {['+', '-', '*', '/'].map(op => (
                <button
                    key={op}
                    className={`task-type-button ${selectedOperations[op] ? 'selected' : ''}`}
                    onClick={() => onOperationChange(op)}
                >
                    {op === '+' ? 'Sabiranje' :
                     op === '-' ? 'Oduzimanje' :
                     op === '*' ? 'Množenje' : 'Deljenje'}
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
                    onChange={setRangeValues}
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

    // Define the IncorrectAnswers component
    const IncorrectAnswers = ({ incorrectAnswers, duration }) => (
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

    return (
        <div className="math-tasks">
            <h1>Brza matematika</h1>

            <TaskTypeSelector selectedOperations={selectedOperations} onOperationChange={handleOperationChange} />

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
                                onKeyPress={handleKeyPress}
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

                    {showConfetti && <ReactConfetti />}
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