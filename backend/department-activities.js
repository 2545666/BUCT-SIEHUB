const { createActivityOutbox } = require('./activity-outbox');
const path = require('node:path');
const { getHubModuleAccess, getMemberDepartments, isValidManagedDepartment } = require('./organization');
const managedScopes = user => getHubModuleAccess(user).filter(item => item.accessLevel === 'manage');
const canRead = (user, scope) => managedScopes(user).some(item => item.organization === scope.organization && item.department === scope.department);
const labels = { calibrate_performance: '校准绩效成绩', create: '提交反馈', revoke: '撤回反馈', update_status: '更新反馈状态', upload_department_files: '上传部门资料', delete_department_file: '删除部门资料', create_department_notice: '发布部门通知', update_department_notice: '修改部门通知', create_performance_records: '录入绩效记录', upsert_performance_evaluation: '提交绩效评价', delete_department_performance_record: '删除绩效记录', update_performance_policy: '修改考核标准', reset_performance_policy: '重置考核标准', update_department_performance_roster: '更新考核名单', add_department_volunteer: '添加部门成员', remove_department_volunteer: '移除部门成员', save_department_introduction_draft: '保存部门介绍', publish_department_introduction: '发布部门介绍', submit_siebridge_course: '提交课程', submit_siebridge_resource: '上传课程资料', review_siebridge_course: '审核课程', review_siebridge_resource: '审核课程资料' };
function operation(req) {
  const path = req.originalUrl.split('?')[0];
  if (!/^\/api\/(hub\/departments\/|siebridge\/|(?:admin\/)?feedback|admin\/performance(?:\/|$))/.test(path) || path.endsWith('/activities')) return null;
  if (req.method === 'GET' && !/\/(download|preview)(\/|$)/.test(path)) return null;
  if (!['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) return null;
  if (path.startsWith('/api/admin/performance')) return path.endsWith('/calibrate') ? '校准绩效成绩' : req.method === 'DELETE' ? '删除绩效记录' : '录入绩效记录';
  if (path.includes('/reply')) return path.endsWith('/recall') ? '撤回反馈回复' : '回复反馈';
  const verb = req.method === 'GET' ? (path.includes('/download') ? '下载' : '预览') : req.method === 'DELETE' ? '删除' : req.method === 'POST' ? '提交' : '修改';
  const names = [['performance-evaluations', '绩效评价'], ['performance-records', '绩效记录'], ['performance-policy', '考核标准'], ['roster', '考核名单'], ['introduction', '部门介绍'], ['notices', '部门通知'], ['files', '部门资料'], ['members', '部门成员'], ['courses', '课程'], ['resources', '课程资料'], ['feedback', '反馈']];
  return verb + (names.find(([part]) => path.includes(part))?.[1] || '部门业务');
}
function scopesFor(req) {
  if (req.activityScopes) return [...new Map(req.activityScopes.filter(isValidManagedDepartment).map(({ organization, department }) => [`${organization}:${department}`, { organization, department }])).values()];
  const scope = { organization: req.params.organization, department: req.params.department };
  if (isValidManagedDepartment(scope)) return [scope];
  if (req.originalUrl.startsWith('/api/siebridge/')) return [{ organization: 'student_union', department: 'academic_technology' }];
  if ((req.originalUrl.startsWith('/api/feedback') || req.originalUrl.startsWith('/api/admin/feedback'))) return [{ organization: 'student_union', department: 'student_rights' }];
  return [];
}
function installActivities({ app, mongoose, authenticate, outbox: suppliedOutbox }) {
  const schema = new mongoose.Schema({ user: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, name: String, studentId: String, memberRole: String, organization: String, department: String, action: String, target: String, status: String }, { timestamps: true });
  schema.index({ organization: 1, department: 1, memberRole: 1, createdAt: -1 });
  const Activity = mongoose.model('DepartmentActivity', schema);
  const outbox = suppliedOutbox || createActivityOutbox(path.resolve(__dirname, '../activity-outbox'), async rows => {
    for (const row of rows) await Activity.updateOne({ _id: row._id }, { $setOnInsert: row }, { upsert: true, timestamps: false });
  });
  app.get('/api/hub/departments/:organization/:department/activities', authenticate, async (req, res) => {
    const scope = { organization: req.params.organization, department: req.params.department };
    if (!canRead(req.user, scope)) return res.status(403).json({ success: false, message: '无权查看该部门动态' });
    try {
      const page = Math.max(1, Math.min(100000, parseInt(req.query.page, 10) || 1));
      const query = { ...scope };
      if (!req.user.isUltimateAdmin && req.user.memberRole !== 'presidium') query.memberRole = 'volunteer';
      const [logs, total] = await Promise.all([Activity.find(query).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * 20).limit(20).lean(), Activity.countDocuments(query)]);
      res.set('Cache-Control', 'no-store');
      res.json({ success: true, logs, pagination: { page, pages: Math.max(1, Math.ceil(total / 20)), total } });
    } catch (error) { res.status(500).json({ success: false, message: '读取部门动态失败' }); }
  });
  const track = req => {
    if (req.activityTracked) return;
    req.activityTracked = true;
    req.res.once('finish', () => {
      const action = operation(req);
      if (!action || req.res.statusCode >= 400) return;
      const user = req.user;
      const membership = [...getMemberDepartments(user), ...managedScopes(user)];
      const scopes = scopesFor(req).filter(scope => user.isUltimateAdmin || membership.some(item => item.organization === scope.organization && item.department === scope.department));
      const target = req.activityTarget || req.body?.activityName || req.body?.title || req.body?.name || req.params.id || req.params.resourceId || req.params.courseId || '';
      const rows = scopes.map(scope => ({ _id: new mongoose.Types.ObjectId(), createdAt: new Date(), updatedAt: new Date(), ...scope, user: user._id, name: user.name, studentId: user.studentId, memberRole: user.memberRole, action: labels[req.activityAction] || action, target: String(target).slice(0, 160), status: String(req.activityStatus || '').slice(0, 40) }));
      if (rows.length) {
        try { outbox.enqueue(rows); void outbox.drain().catch(error => console.error('部门动态重试失败', error.message)); }
        catch (error) { console.error('部门动态持久化失败', error.message); }
      }
    });
  };
  track.start = outbox.start;
  return track;
}
module.exports = { installActivities, canRead, operation, scopesFor };
