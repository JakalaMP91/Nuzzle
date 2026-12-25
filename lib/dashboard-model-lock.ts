const modelLock = 'nuzzle-dashboard-model-mutation';
export class ModelBusyError extends Error {}

// A command holds this lock through validation and fetch invocation. Model and
// anchor mutations acquire the same lock, so a validated target cannot change
// between the last check and dispatch. Never wait silently behind another tab.
export async function withDashboardModelLock<T>(operation: () => Promise<T>): Promise<T> {
  if (!navigator.locks) throw new ModelBusyError('Model lock unavailable');
  return navigator.locks.request(modelLock, {ifAvailable:true}, async lock => {
    if (!lock) throw new ModelBusyError('Model is in use');
    return operation();
  });
}
