import { index, route, type RouteConfig } from '@react-router/dev/routes';

export default [
  index('routes/home.tsx'),
  route('status', 'routes/status.tsx'),
  route('sign-in', 'routes/sign-in.tsx'),
  route('two-step', 'routes/two-step.tsx'),
  route('companies', 'routes/companies.tsx'),
  route('companies/:id', 'routes/company.tsx'),
  route('*', 'routes/not-found.tsx'),
] satisfies RouteConfig;
