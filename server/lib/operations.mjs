const fulfilmentTransitions = Object.freeze({
  requested: ['scheduled', 'cancelled'],
  scheduled: ['rescheduled', 'cancelled'],
  assigned: ['en_route', 'rescheduled', 'cancelled'],
  en_route: ['arrived', 'failed'],
  arrived: ['handed_over', 'completed', 'failed'],
  handed_over: ['completed', 'failed'],
  failed: ['rescheduled', 'cancelled'],
  rescheduled: ['scheduled', 'cancelled'],
});

export function isFulfilmentTransitionAllowed(from, to) {
  return (fulfilmentTransitions[from] || []).includes(to);
}

export function getFulfilmentTransitions(from) {
  return [...(fulfilmentTransitions[from] || [])];
}

const jobTransitions = Object.freeze({
  laundry: {
    intake: ['inspection', 'on_hold'],
    inspection: ['awaiting_approval', 'sorting', 'on_hold'],
    awaiting_approval: ['sorting', 'on_hold'],
    sorting: ['washing', 'treatment', 'on_hold'],
    washing: ['treatment', 'drying', 'on_hold'],
    treatment: ['washing', 'drying', 'on_hold'],
    drying: ['finishing', 'quality_check', 'on_hold'],
    finishing: ['quality_check', 'on_hold'],
    quality_check: ['packaging', 'rework', 'on_hold'],
    rework: ['washing', 'treatment', 'finishing', 'quality_check'],
    packaging: ['ready'],
    ready: ['released'],
    released: ['closed'],
    on_hold: ['inspection', 'sorting', 'washing', 'quality_check'],
  },
  cleaning: {
    assessment: ['quoted', 'awaiting_approval', 'on_hold'],
    quoted: ['awaiting_approval', 'scheduled', 'on_hold'],
    awaiting_approval: ['scheduled', 'on_hold'],
    scheduled: ['assigned', 'on_hold'],
    assigned: ['in_progress', 'on_hold'],
    in_progress: ['quality_check', 'on_hold'],
    quality_check: ['completed', 'rework', 'in_progress'],
    rework: ['in_progress', 'quality_check'],
    completed: ['closed'],
    on_hold: ['scheduled', 'assigned', 'in_progress'],
  },
});

export function isJobTransitionAllowed(family, from, to) {
  return (jobTransitions[family]?.[from] || []).includes(to);
}

export function getJobTransitions(family, from) {
  return [...(jobTransitions[family]?.[from] || [])];
}
