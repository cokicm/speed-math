import React from 'react';

// Shows the persisted exam history (best/average time, mistakes, recent runs).
// Renders nothing when there are no records yet.
function UserMetricDisplay({ records }) {
    if (!records || records.length === 0) {
        return null;
    }

    const times = records.map(record => record.timeTaken);
    const bestTime = Math.min(...times);
    const averageTime = Math.round(times.reduce((sum, t) => sum + t, 0) / times.length);
    const totalMistakes = records.reduce((sum, record) => sum + record.incorrectAnswers.length, 0);
    const bestStreak = Math.max(0, ...records.map(record => record.bestStreak || 0));

    return (
        <div className="user-metrics">
            <h3>Statistika</h3>
            <p>
                Testova: {records.length} | Najbolje vreme: {bestTime}s |
                Prosečno vreme: {averageTime}s | Ukupno grešaka: {totalMistakes}
                {bestStreak > 0 && ` | Najduži niz tačnih: ${bestStreak}`}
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
