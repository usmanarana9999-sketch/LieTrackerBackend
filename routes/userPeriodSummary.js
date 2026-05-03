const express = require('express');
const { getUserPeriodSummaryWithOptions } = require('../modules/user-period-summary/userPeriodSummary.service');

const router = express.Router();

router.get('/:identifier', async (req, res) => {
  try {
    const data = await getUserPeriodSummaryWithOptions(req.params.identifier, {
      startDate: req.query.startDate,
      endDate: req.query.endDate,
    });

    if (!data.user) {
      return res.status(404).json({
        success: false,
        message: 'User not found for tracking period summary',
      });
    }

    res.json({
      success: true,
      data,
    });
  } catch (error) {
    console.error('[Backend] User period summary error:', error);
    res.status(500).json({
      success: false,
      message: 'Unable to fetch user tracking period summary',
    });
  }
});

module.exports = router;
