function canWrite(result, threshold = 0.8) {
  return Boolean(result?.write_operation) && !result.requires_confirmation && Number(result.confidence) >= threshold;
}

function needsClarification(result, threshold = 0.8) {
  return Boolean(result?.write_operation) && Number(result.confidence) < threshold;
}

module.exports = { canWrite, needsClarification };
