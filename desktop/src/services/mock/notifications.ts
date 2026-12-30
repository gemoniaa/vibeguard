import type { NotificationService } from '../contracts';
export const mockNotifications: NotificationService = {
  welcome: () => ({ title: 'This is a demo workspace', body: 'Repositories, findings and fixes are sample data. Nothing is read from or written to GitHub.' }),
};
