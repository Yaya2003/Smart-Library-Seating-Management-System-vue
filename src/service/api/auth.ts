import { request } from '../request';

export function registerUser(user: any) {
  return request<Api.Auth.LoginToken>({
    url: '/auth/register',
    method: 'post',
    data: user
  });
}

export function saveOrUpdateUser(user: any) {
  return request<boolean>({
    url: '/auth/saveOrUpdateUser',
    method: 'post',
    data: user
  });
}

export function deleteUser(userId: number) {
  return request<Api.Auth.LoginToken>({
    url: `/auth/deleteUser/${userId}`,
    method: 'delete'
  });
}

export function registerFaceInfo(data: any) {
  // Use dev proxy by default to avoid CORS; override with VITE_FACE_API_URL if needed.
  const baseURL = import.meta.env.VITE_FACE_API_URL || '/proxy-face-api';
  return request<Api.Auth.LoginToken>({
    url: '/register',
    method: 'post',
    data,
    baseURL
  });
}

export function addFaceInfo() {
  return request<Api.Auth.LoginToken>({
    url: '/auth/addFaceInfo',
    method: 'post'
  });
}

export function updateProfile(data: any) {
  return request<boolean>({
    url: '/auth/profile',
    method: 'post',
    data
  });
}

export function deleteBatchUser(userIds: number[]) {
  return request<Api.Auth.LoginToken>({
    url: '/auth/deleteBatchUser',
    method: 'delete',
    data: userIds
  });
}

/**
 * Login
 *
 * @param userName User name
 * @param password Password
 */
export function fetchLogin(userId: number, userName: string, password: string) {
  return request<Api.Auth.LoginToken>({
    url: '/auth/login',
    method: 'post',
    data: {
      userId,
      userName,
      password
    }
  });
}

export function fetchLoginByEmailCode(email: string, code: string) {
  return request<Api.Auth.LoginToken>({
    url: '/auth/loginByEmailCode',
    method: 'post',
    data: {
      email,
      code
    }
  });
}

export function fetchLoginByUserId(userId: number) {
  return request<Api.Auth.LoginToken>({
    url: '/auth/loginByUserId',
    method: 'get',
    params: { userId }
  });
}

export function sendEmailCode(email: string) {
  return request<boolean>({
    url: '/auth/sendEmailCode',
    method: 'post',
    params: { email }
  });
}

/** Get user info */
export function fetchGetUserInfo() {
  return request<Api.Auth.UserInfo>({ url: '/auth/getUserInfo' });
}

export function changePassword(data: { oldPassword: string; newPassword: string }) {
  return request<boolean>({
    url: '/auth/changePassword',
    method: 'post',
    data
  });
}

export function resetPasswordByEmail(data: { email: string; code: string; newPassword: string }) {
  return request<boolean>({
    url: '/auth/resetPasswordByEmail',
    method: 'post',
    data
  });
}

/**
 * Refresh token
 *
 * @param refreshToken Refresh token
 */
export function fetchRefreshToken(refreshToken: string) {
  return request<Api.Auth.LoginToken>({
    url: '/auth/refreshToken',
    method: 'post',
    data: {
      refreshToken
    }
  });
}

/**
 * return custom backend error
 *
 * @param code error code
 * @param msg error message
 */
export function fetchCustomBackendError(code: string, msg: string) {
  return request({ url: '/auth/error', params: { code, msg } });
}
