module.exports = {
  testEnvironment: "node",
  testMatch: ["**/server/__tests__/**/*.test.js", "**/collector/__tests__/**/*.test.js"],
  testPathIgnorePatterns: [
    "/node_modules/",
    "/llm/",
    "/open-computer/",
  ],
};
