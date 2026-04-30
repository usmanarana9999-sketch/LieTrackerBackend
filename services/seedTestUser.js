const User = require('../models/User');

async function seedTestUser() {
  try {
    const email = 'usman1@zikzak.site';
    const username = 'usman1';
    const password = '@@6upaRustam2917';

    const existingUser = await User.findOne({ email: email.toLowerCase() });
    if (!existingUser) {
      const user = new User({ username, email, password });
      await user.save();
      console.log('[Backend] Seeded test user:', email);
    } else {
      console.log('[Backend] Test user already exists:', email);
    }
  } catch (error) {
    console.error('[Backend] Seed user error:', error);
  }
}

module.exports = {
  seedTestUser,
};
