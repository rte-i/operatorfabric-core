/* Copyright (c) 2026, RTE (http://www.rte-france.com)
 * See AUTHORS.txt
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 * SPDX-License-Identifier: MPL-2.0
 * This file is part of the OperatorFabric project.
 */

import {HttpClient} from '@angular/common/http';
import {OAuthErrorEvent, OAuthService} from 'angular-oauth2-oidc';
import {CodeAuthenticationHandler} from './CodeAuthenticationHandler';

const RETRY_KEY = 'code_flow_authentication_expired_retry';

describe('CodeAuthenticationHandler', () => {
    let oauthService: jasmine.SpyObj<OAuthService>;
    let handler: CodeAuthenticationHandler;
    let initialUrl: string;

    function setUrlSearch(search: string) {
        globalThis.history.replaceState(null, '', `${globalThis.location.pathname}${search}`);
    }

    function rejectLoginWith(params: object) {
        oauthService.tryLogin.and.returnValue(Promise.reject(new OAuthErrorEvent('code_error', {}, params)));
    }

    async function login() {
        await (handler as any).login();
    }

    beforeEach(() => {
        // Another spec (ExternalAppIFrameView) replaces history.replaceState with a no-op and never restores it:
        // remove that own property to use the native History.prototype.replaceState again
        delete (globalThis.history as any).replaceState;
        initialUrl = globalThis.location.href;
        globalThis.sessionStorage.removeItem(RETRY_KEY);
        oauthService = jasmine.createSpyObj<OAuthService>('OAuthService', [
            'tryLogin',
            'hasValidAccessToken',
            'initCodeFlow'
        ]);
        handler = new CodeAuthenticationHandler({} as HttpClient, oauthService);
    });

    afterEach(() => {
        globalThis.history.replaceState(null, '', initialUrl);
        globalThis.sessionStorage.removeItem(RETRY_KEY);
    });

    it('should restart the code flow when the auth server returns authentication_expired', async () => {
        setUrlSearch('?error=temporarily_unavailable&error_description=authentication_expired');
        rejectLoginWith({error: 'temporarily_unavailable', error_description: 'authentication_expired'});

        await login();

        expect(oauthService.initCodeFlow).toHaveBeenCalledTimes(1);
        expect(globalThis.sessionStorage.getItem(RETRY_KEY)).toEqual('true');
    });

    it('should remove the auth server error from the url', async () => {
        setUrlSearch('?error=temporarily_unavailable&error_description=authentication_expired&iss=http%3A%2F%2Fkc');
        rejectLoginWith({error: 'temporarily_unavailable', error_description: 'authentication_expired'});

        await login();

        expect(globalThis.location.search).toEqual('');
    });

    it('should not restart the code flow twice when authentication_expired is returned again', async () => {
        globalThis.sessionStorage.setItem(RETRY_KEY, 'true');
        setUrlSearch('?error=temporarily_unavailable&error_description=authentication_expired');
        rejectLoginWith({error: 'temporarily_unavailable', error_description: 'authentication_expired'});

        await login();

        expect(oauthService.initCodeFlow).not.toHaveBeenCalled();
    });

    it('should not restart the code flow when the auth server returns another error', async () => {
        setUrlSearch('?error=access_denied');
        rejectLoginWith({error: 'access_denied'});

        await login();

        expect(oauthService.initCodeFlow).not.toHaveBeenCalled();
        expect(globalThis.sessionStorage.getItem(RETRY_KEY)).toBeNull();
    });

    it('should start the code flow when there is no valid access token', async () => {
        oauthService.tryLogin.and.returnValue(Promise.resolve(true));
        oauthService.hasValidAccessToken.and.returnValue(false);

        await login();

        expect(oauthService.initCodeFlow).toHaveBeenCalledTimes(1);
    });

    it('should reset the retry flag when the login succeeds', async () => {
        globalThis.sessionStorage.setItem(RETRY_KEY, 'true');
        oauthService.tryLogin.and.returnValue(Promise.resolve(true));
        oauthService.hasValidAccessToken.and.returnValue(true);
        spyOn(handler as any, 'setUserAuthenticated');
        spyOn(handler, 'updateAfterSilentRefresh');

        await login();

        expect(oauthService.initCodeFlow).not.toHaveBeenCalled();
        expect(globalThis.sessionStorage.getItem(RETRY_KEY)).toBeNull();
    });
});
