import { ApiError, apiHandler, queryId } from '@/utils/api-handler';
import { SoarError, testSoarInstance } from '@/utils/soar-api';

// Tests a SOAR instance with GET requests only (one page of cases, one case's details).
export default apiHandler({
  POST: async (req, res) => {
    try {
      const data = await testSoarInstance(queryId(req));
      res.status(200).json({ isSuccess: true, message: data.message, data });
    } catch (error) {
      throw new ApiError(400, error instanceof SoarError ? error.message : 'Connection failed.');
    }
  }
});
