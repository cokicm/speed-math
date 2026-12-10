import React from 'react';

// Shows a user's persisted exam history (best/average time, mistakes, recent runs).
// Renders nothing when the selected user has no records yet.
function UserMetricDisplay({ user, records }) {
    if (!user || !records || records.length === 0) {
        return null;
    }

    const times = records.map(record => record.timeTaken);
    const bestTime = Math.min(...times);
    const averageTime = Math.round(times.reduce((sum, t) => sum + t, 0) / times.length);
    const totalMistakes = records.reduce((sum, record) => sum + record.incorrectAnswers.length, 0);

    return (
        <div className="user-metrics">
            <h3>Statistika: {user}</h3>
            <p>
                Testova: {records.length} | Najbolje vreme: {bestTime}s |
                Prosečno vreme: {averageTime}s | Ukupno grešaka: {totalMistakes}
            </p>

            <h4>Poslednji testovi</h4>
            {records.slice(-5).reverse().map(record => (
                <p key={record.completedAt}>
                    {new Date(record.completedAt).toLocaleString('sr-RS')} —
                    vreme: {record.timeTaken}s, grešaka: {record.incorrectAnswers.length}
                </p>
            ))}
        </div>
    );
}

export default UserMetricDisplay;
