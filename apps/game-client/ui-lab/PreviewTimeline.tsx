import { useState } from 'react';

export type PreviewTimelineState = {
  end: number;
  initial: number;
  contact?: number;
  markers: { label: string; time: number }[];
};

export default function PreviewTimeline({ timeline, seek }: {
  timeline: PreviewTimelineState;
  seek: (time: number) => void;
}) {
  const [time, setTime] = useState(timeline.initial);
  function move(next: number) {
    const safe = Math.max(0, Math.min(next, timeline.end - 1));
    setTime(safe);
    seek(safe);
  }
  return <div className="lab-timeline">
    <label className="lab-field">Effect timeline
      <input type="range" min={0} max={timeline.end - 1} value={time} onChange={event => move(event.target.valueAsNumber)} />
    </label>
    <div className="lab-time-readout">
      <label>Time (ms) <input type="number" min={0} max={timeline.end - 1} value={time} onChange={event => {
        if (event.currentTarget.validity.valid && Number.isFinite(event.currentTarget.valueAsNumber)) {
          move(event.currentTarget.valueAsNumber);
        }
      }} /></label>
      <small>{timeline.contact === undefined ? `${timeline.end} ms` : `Contact ${timeline.contact} / ${timeline.end} ms`}</small>
    </div>
    <div className="lab-timeline-ruler" aria-label="Timeline markers">
      {timeline.markers.map(marker => <button key={marker.label} type="button" onClick={() => move(marker.time)}>{marker.label}</button>)}
    </div>
  </div>;
}
