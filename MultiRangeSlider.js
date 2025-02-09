import { useState } from "react";
import { Range } from "react-range";

function MultiRangeSlider() {
    const [values, setValues] = useState([2, 8]);

    return (
        <div>
            <Range
                step={1}
                min={1}
                max={10}
                values={values}
                onChange={(values) => setValues(values)}
                renderTrack={({ props, children }) => (
                    <div {...props} style={{ height: "6px", width: "100%", background: "#ddd" }}>
                        {children}
                    </div>
                )}
                renderThumb={({ props }) => (
                    <div {...props} style={{ height: "20px", width: "20px", background: "yellow" }} />
                )}
            />
            <p>Min: {values[0]}, Max: {values[1]}</p>
        </div>
    );
}

export default MultiRangeSlider;