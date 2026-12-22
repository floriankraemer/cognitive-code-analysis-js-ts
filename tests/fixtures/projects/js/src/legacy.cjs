module.exports.label = function (code) {
  if (code === 1) return 'new';
  if (code === 2) return 'paid';
  if (code === 3) return 'sent';
  return 'unknown';
};

exports.double = (value) => value * 2;

module.exports = {
  isEmpty(list) {
    return list.length === 0;
  },
};
