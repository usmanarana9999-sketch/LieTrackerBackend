const express = require('express');
const { getUserPeriodSummary } = require('../modules/user-period-summary/userPeriodSummary.service');

const router = express.Router();

router.get('/:identifier', async (req, res) => {
  try {
    const data = await getUserPeriodSummary(req.params.identifier);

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
