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
  completedStatus: count => `${count} done today · No limit`,
  limitedStatus: (count, limit) => `${count} / ${limit} done today`,
  reachedStatus: 'Daily limit reached.',
};
