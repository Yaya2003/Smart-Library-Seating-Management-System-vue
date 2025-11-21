import { request } from '../request';

/** get role list */
export function fetchGetRoomList(params?: Api.SystemManage.RoomSearchParams) {
  return request<Api.SystemManage.RoomList>({
    url: '/room/getRoomList',
    method: 'get',
    params
  });
}

/**
 * get all roles
 *
 * these roles are all enabled
 */
export function fetchGetAllRooms() {
  return request<Api.SystemManage.Room[]>({
    url: '/room/getAllRooms',
    method: 'get'
  });
}

/** get user list */
export function fetchGetUserList(params?: Api.SystemManage.UserSearchParams) {
  return request<Api.SystemManage.UserList>({
    url: '/systemManage/getUserList',
    method: 'get',
    params
  });
}

/** import students */
export function importStudents(data: FormData) {
  return request<boolean>({
    url: '/systemManage/importStudents',
    method: 'post',
    data,
    headers: { 'Content-Type': 'multipart/form-data' }
  });
}

/** import teachers */
export function importTeachers(data: FormData) {
  return request<boolean>({
    url: '/systemManage/importTeachers',
    method: 'post',
    data,
    headers: { 'Content-Type': 'multipart/form-data' }
  });
}

/** get menu list */
export function fetchGetMenuList() {
  return request<Api.SystemManage.MenuList>({
    url: '/systemManage/getMenuList/v2',
    method: 'get'
  });
}

/** get all pages */
export function fetchGetAllPages() {
  return request<string[]>({
    url: '/systemManage/getAllPages',
    method: 'get'
  });
}

/** get menu tree */
export function fetchGetMenuTree() {
  return request<Api.SystemManage.MenuTree[]>({
    url: '/systemManage/getMenuTree',
    method: 'get'
  });
}

/** college list */
export function fetchCollegeList(params?: Api.SystemManage.CollegeSearchParams) {
  return request<Api.SystemManage.CollegeList>({
    url: '/college/list',
    method: 'get',
    params
  });
}

export function saveOrUpdateCollege(data: Partial<Api.SystemManage.College>) {
  return request<boolean>({
    url: '/college/saveOrUpdate',
    method: 'post',
    data
  });
}

export function deleteCollege(collegeId: number) {
  return request<boolean>({
    url: `/college/${collegeId}`,
    method: 'delete'
  });
}

/** class list */
export function fetchClassList(params?: Api.SystemManage.ClassSearchParams) {
  return request<Api.SystemManage.ClassList>({
    url: '/classInfo/list',
    method: 'get',
    params
  });
}

export function saveOrUpdateClass(data: Partial<Api.SystemManage.ClassInfo>) {
  return request<boolean>({
    url: '/classInfo/saveOrUpdate',
    method: 'post',
    data
  });
}

export function deleteClass(classId: number) {
  return request<boolean>({
    url: `/classInfo/${classId}`,
    method: 'delete'
  });
}

export function importCollege(data: FormData) {
  return request<boolean>({
    url: '/college/import',
    method: 'post',
    data,
    headers: { 'Content-Type': 'multipart/form-data' }
  });
}

export function importClass(data: FormData) {
  return request<boolean>({
    url: '/classInfo/import',
    method: 'post',
    data,
    headers: { 'Content-Type': 'multipart/form-data' }
  });
}
