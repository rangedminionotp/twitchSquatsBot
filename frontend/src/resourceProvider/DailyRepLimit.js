export default {
  editButton: 'Edit limit',
  noLimit: 'No limit',
  changeZone: 'Change',
  resetStatus: zone => `Resets at midnight · ${zone}`,
  limitLabel: 'Max reps per day',
  timezoneLabel: 'Time zone',
  timezoneButton: 'Use my local time zone',
  saveButton: 'Save',
  savedStatus: 'Daily rep limit saved.',
  completedStatus: count => `Today · ${count} · No limit`,
  limitedStatus: (count, limit) => `Today · ${count}/${limit}`,
  reachedStatus: 'Daily limit reached.',
};
