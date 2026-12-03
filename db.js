const { handleDb } = require("./_backend");

module.exports = async function handler(req, res) {
  return handleDb(req, res);
};
