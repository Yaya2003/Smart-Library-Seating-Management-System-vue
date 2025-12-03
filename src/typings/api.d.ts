/**
 * Namespace Api
 *
 * All backend api type
 */
declare namespace Api {
  namespace Common {
    /** common params of paginating */
    interface PaginatingCommonParams {
      /** current page number */
      current: number;
      /** page size */
      size: number;
      /** total count */
      total: number;
    }

    /** common params of paginating query list data */
    interface PaginatingQueryRecord<T = any> extends PaginatingCommonParams {
      records: T[];
    }

    /** common search params of table */
    type CommonSearchParams = Pick<Common.PaginatingCommonParams, 'current' | 'size'>;

    /**
     * enable state
     *
     * - "1": enabled
     * - "2": disabled
     */
    type EnableStatus = '1' | '2';

    /** common record */
    type CommonRecord<T = any> = {
      /** record id */
      id: number;
      /** record creator */
      createBy: string;
      /** record create time */
      createTime: string;
      /** record updater */
      updateBy: string;
      /** record update time */
      updateTime: string;
      /** record state */
      state: EnableStatus;
    } & T;
  }

  /**
   * Namespace Auth
   *
   * Backend api module: "auth"
   */
  namespace Auth {
    interface LoginToken {
      token: string;
      refreshToken: string;
    }

    interface UserInfo {
      userId: string;
      userName: string;
      phone: string;
      email: string;
      faceInfo: number;
      className: string;
      department: string;
      roles: string[];
      buttons: string[];
      gender?: string;
      age?: number;
      /** 是否仍为默认密码，用于强制修改密码 */
      defaultPassword?: boolean;
    }
  }

  /**
   * Namespace Route
   *
   * Backend api module: "route"
   */
  namespace Route {
    type ElegantConstRoute = import('@elegant-router/types').ElegantConstRoute;

    interface MenuRoute extends ElegantConstRoute {
      id: string;
    }

    interface UserRoute {
      routes: MenuRoute[];
      home: import('@elegant-router/types').LastLevelRouteKey;
    }
  }

  /**
   * namespace SystemManage
   *
   * backend api module: "systemManage"
   */
  namespace SystemManage {
    /** role */
    type Room = Common.CommonRecord<{
      roomId: number;
      roomName: string;
      floor: number;
      row: number;
      column: number;
      state: string;
    }>;

    /** role search params */
    type RoomSearchParams = Partial<
      Pick<Api.SystemManage.Room, 'roomId' | 'floor' | 'roomName' | 'state'> & Common.CommonSearchParams
    >;

    /** role list */
    type RoomList = Common.PaginatingQueryRecord<Room>;

    /** all role */
    type AllRole = Pick<Room, 'roomId' | 'roomName' | 'floor'>;

    /**
     * user gender
     *
     * - "1": "male"
     * - "2": "female"
     */
    type UserGender = '1' | '2';

    /** user */
    type User = Common.CommonRecord<{
      userId: number;
      /** user name */
      userName: string;

      age: number | null;
      /** user gender */
      gender: UserGender;
      /** user phone */
      phone: string;
      /** user email */
      email: string;
      /** user role code collection */
      roles: string | string[];
      state: string;

      faceInfo: number | null;

      className: string | string[];
      classId?: number | null;
      department: string | string[];
      collegeId?: number | null;
    }>;

    /** user search params */
    type UserSearchParamsBase = Partial<
      Pick<
        Api.SystemManage.User,
        | 'userId'
        | 'userName'
        | 'gender'
        | 'phone'
        | 'email'
        | 'className'
        | 'department'
        | 'state'
        | 'collegeId'
        | 'classId'
        | 'roles'
      > &
        Common.CommonSearchParams
    >;

    type UserSearchParams = UserSearchParamsBase & {
      /** filter by single role */
      role?: string;
    };
    >;

    /** user list */
    type UserList = Common.PaginatingQueryRecord<User>;

    type College = {
      collegeId: number;
      collegeName: string;
      collegeCode?: string | null;
      remark?: string | null;
      createAt?: string;
      updateAt?: string;
    };

    type CollegeSearchParams = Partial<Pick<College, 'collegeName'> & Common.CommonSearchParams>;

    type CollegeList = Common.PaginatingQueryRecord<College>;

    type ClassInfo = {
      classId: number;
      className: string;
      collegeId: number;
      grade?: string | null;
      remark?: string | null;
      createAt?: string;
      updateAt?: string;
    };

    type ClassSearchParams = Partial<Pick<ClassInfo, 'className' | 'collegeId'> & Common.CommonSearchParams>;

    type ClassList = Common.PaginatingQueryRecord<ClassInfo>;

    /**
     * menu type
     *
     * - "1": directory
     * - "2": menu
     */
    type MenuType = '1' | '2';

    type MenuButton = {
      /**
       * button code
       *
       * it can be used to control the button permission
       */
      code: string;
      /** button description */
      desc: string;
    };

    /**
     * icon type
     *
     * - "1": iconify icon
     * - "2": local icon
     */
    type IconType = '1' | '2';

    type MenuPropsOfRoute = Pick<
      import('vue-router').RouteMeta,
      | 'i18nKey'
      | 'keepAlive'
      | 'constant'
      | 'order'
      | 'href'
      | 'hideInMenu'
      | 'activeMenu'
      | 'multiTab'
      | 'fixedIndexInTab'
      | 'query'
    >;

    type Menu = Common.CommonRecord<{
      /** parent menu id */
      parentId: number;
      /** menu type */
      menuType: MenuType;
      /** menu name */
      menuName: string;
      /** route name */
      routeName: string;
      /** route path */
      routePath: string;
      /** component */
      component?: string;
      /** iconify icon name or local icon name */
      icon: string;
      /** icon type */
      iconType: IconType;
      /** buttons */
      buttons?: MenuButton[] | null;
      /** children menu */
      children?: Menu[];
    }> &
      MenuPropsOfRoute;

    /** menu list */
    type MenuList = Common.PaginatingQueryRecord<Menu>;

    type MenuTree = {
      id: number;
      label: string;
      pId: number;
      children?: MenuTree[];
    };
  }
}
