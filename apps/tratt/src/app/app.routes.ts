import { Routes } from '@angular/router';

import { ALoginGuard, LoadingComponent } from './core/pages';
import { LoginComponent } from './core/pages/login';
import {
  APP_INITIALIZED_GUARD,
  CONFIG_LOADED_GUARD,
} from './core/shared/guard/appconfig-load.guard';
import { IDB_LOADED_GUARD } from './core/shared/guard/idb.activateguard';
import { WORKBENCH_SESSION_GUARD } from './core/shared/guard/workbench-session.guard';

export const APP_ROUTES: Routes = [
  { path: 'load', component: LoadingComponent },
  // The workbench is the start page. With no file loaded it shows the
  // welcome view (the old /local page); see WorkbenchWelcomeComponent.
  {
    path: '',
    pathMatch: 'full',
    loadComponent: () =>
      import('./core/pages/workbench/workbench.component').then(
        (m) => m.WorkbenchComponent,
      ),
    canActivate: [APP_INITIALIZED_GUARD, WORKBENCH_SESSION_GUARD],
    data: { localOnly: true, ownMain: true },
  },
  // Old addresses of the start page and the workbench.
  { path: 'local', redirectTo: '' },
  { path: 'workbench', redirectTo: '' },
  {
    path: 'login',
    title: 'g.login',
    component: LoginComponent,
    data: { ownMain: true },
    canActivate: [APP_INITIALIZED_GUARD, ALoginGuard],
  },
  {
    path: 'intern',
    loadChildren: () =>
      import('./core/pages/intern/intern-routing.module').then(
        (m) => m.InternRoutingModule,
      ),
    canActivate: [APP_INITIALIZED_GUARD],
  },
  {
    path: 'test',
    loadComponent: () =>
      import('./core/pages/browser-test/browser-test.component').then(
        (m) => m.BrowserTestComponent,
      ),
    canActivate: [CONFIG_LOADED_GUARD, IDB_LOADED_GUARD],
  },
  {
    path: '404',
    title: 'a11y.not found',
    loadComponent: () =>
      import('./core/pages/error404/error404.component').then(
        (m) => m.Error404Component,
      ),
    canActivate: [APP_INITIALIZED_GUARD],
  },
  {
    path: 'news',
    title: 'g.news',
    loadComponent: () =>
      import('./core/pages/news/news.component').then((m) => m.NewsComponent),
    canActivate: [APP_INITIALIZED_GUARD, CONFIG_LOADED_GUARD, IDB_LOADED_GUARD],
  },
  {
    path: 'features',
    title: 'g.features',
    loadComponent: () =>
      import('./core/pages/features/features.component').then(
        (m) => m.FeaturesComponent,
      ),
    canActivate: [APP_INITIALIZED_GUARD, CONFIG_LOADED_GUARD, IDB_LOADED_GUARD],
  },
  {
    path: 'help-tools',
    title: 'a11y.help tools',
    loadComponent: () =>
      import('./core/pages/help-tools/help-tools.component').then(
        (m) => m.HelpToolsComponent,
      ),
    canActivate: [APP_INITIALIZED_GUARD, CONFIG_LOADED_GUARD],
  },
  {
    path: 'stresstest',
    loadComponent: () =>
      import('./core/tools/stresstest/stresstest.component').then(
        (m) => m.StresstestComponent,
      ),
    canActivate: [APP_INITIALIZED_GUARD, CONFIG_LOADED_GUARD],
  },
  {
    path: 'visp-task/project/:projectId/session/:sessionId/bundle/:bundleId',
    loadComponent: () =>
      import('./core/pages/intern/visp-task/visp-task.component').then(
        (m) => m.VispTaskComponent,
      ),
  },
  { path: '**', redirectTo: '' },
];
