jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('expo-crypto', () => {
  let count = 0;
  return { randomUUID: () => `uuid-${(count += 1)}` };
});
