Pod::Spec.new do |s|
  s.name = 'OfficeLan'
  s.version = '1.0.0'
  s.summary = 'Certificate-bound connections to an Office Bot computer'
  s.license = 'MIT'
  s.author = 'Office Bot'
  s.homepage = 'https://github.com/norbertbylak/office-bot'
  s.source = { :git => 'https://github.com/norbertbylak/office-bot.git' }
  s.platform = :ios, '16.4'
  s.swift_version = '5.9'
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.source_files = '*.swift'
end
